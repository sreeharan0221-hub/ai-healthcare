import { NextResponse } from 'next/server';
import { queryLogs } from '@/backend/services/splunk-server';

interface RawSplunkEntry {
  time?: number;
  sourcetype?: string;
  event?: {
    severity?: string;
    nodeName?: string;
    summary?: string;
    goal?: string;
    action?: string;
  };
}

export async function GET() {
  try {
    const allLogs = await queryLogs('index=healthtwin');
    const logsArray: RawSplunkEntry[] = Array.isArray(allLogs)
      ? (allLogs as RawSplunkEntry[])
      : [];

    const recentLogs = logsArray
      .slice(-25)
      .reverse()
      .map((entry, idx) => {
        const sevRaw = String(entry?.event?.severity || 'Info').toLowerCase();
        const status: 'info' | 'success' | 'warning' | 'alert' =
          sevRaw === 'critical' || sevRaw === 'high'
            ? 'alert'
            : sevRaw === 'warning'
              ? 'warning'
              : sevRaw === 'success'
                ? 'success'
                : 'info';

        const agentLabel =
          entry?.event?.nodeName ||
          (entry?.sourcetype === 'medicine_scan'
            ? 'Medication Agent'
            : entry?.sourcetype === 'emergency_sos'
              ? 'Emergency Agent'
              : entry?.sourcetype === 'biometric_telemetry'
                ? 'Cardiac Agent'
                : entry?.sourcetype === 'agent_diagnostics'
                  ? 'Swarm Orchestrator'
                  : 'System Monitor');

        const summaryText =
          entry?.event?.summary ||
          entry?.event?.goal ||
          entry?.event?.action ||
          JSON.stringify(entry?.event || {}).slice(0, 120);

        return {
          id: `splunk-${entry.time || Date.now()}-${idx}`,
          timestamp: new Date(entry.time || Date.now()).toLocaleTimeString(),
          agent: agentLabel,
          status,
          message: String(summaryText),
          sourcetype: entry.sourcetype,
        };
      });

    const stats = {
      totalEvents: logsArray.length,
      agentRuns: logsArray.filter((l) => l.sourcetype === 'agent_diagnostics').length,
      medicineScans: logsArray.filter((l) => l.sourcetype === 'medicine_scan').length,
      emergencyEvents: logsArray.filter((l) => l.sourcetype === 'emergency_sos').length,
      warningsOrAlerts: logsArray.filter((l) =>
        ['warning', 'high', 'critical'].includes(String(l?.event?.severity || '').toLowerCase())
      ).length,
    };

    return NextResponse.json({
      success: true,
      logs: recentLogs,
      stats,
    });
  } catch (error: unknown) {
    console.error('Error in /api/mission-logs:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { success: false, logs: [], stats: null, error: message },
      { status: 500 }
    );
  }
}
