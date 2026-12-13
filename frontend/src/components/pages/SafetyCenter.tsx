'use client';

import React, { useState } from 'react';
import {
  Shield, AlertTriangle, CheckCircle, Pill,
  Sparkles, Loader2
} from 'lucide-react';
import { cn } from '@/frontend/lib/utils';
import type { AgentRunResult, UserProfileContext } from '@/backend/agentic/types';

interface SafetyCenterProps {
  userProfile?: UserProfileContext;
}

export default function SafetyCenter({ userProfile }: SafetyCenterProps) {
  const medications = userProfile?.medications || [];
  const [selectedDrug, setSelectedDrug] = useState<number>(0);
  const [candidateDrug, setCandidateDrug] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [agentReport, setAgentReport] = useState<AgentRunResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runSafetyAudit = async (extraDrug?: string) => {
    setIsChecking(true);
    setErrorMsg(null);
    const goal = extraDrug?.trim()
      ? `Check if "${extraDrug.trim()}" has any allergy, drug-drug, or condition conflicts with my active medications.`
      : 'Run a comprehensive Medication Agent safety audit on all my active medications, allergies, and conditions.';

    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          focusAgent: 'medication',
          userProfile
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to run safety audit');
      }
      const data: AgentRunResult = await res.json();
      setAgentReport(data);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Safety Header */}
      <div className="glass-panel p-6 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-4 relative overflow-hidden">
        <div className="absolute -right-20 -top-20 w-60 h-60 bg-medical-teal/10 rounded-full blur-[80px] pointer-events-none" />
        <div className="flex items-center gap-4 z-10">
          <div className="w-14 h-14 rounded-2xl bg-medical-teal/10 border border-medical-teal/20 flex items-center justify-center text-medical-teal">
            <Shield className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-display font-bold text-white">Medication Safety Center</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live pharmacovigilance checks against your active medications, allergies, and medical conditions
            </p>
          </div>
        </div>

        <button
          onClick={() => runSafetyAudit()}
          disabled={isChecking || medications.length === 0}
          className="px-4 py-2.5 rounded-xl bg-medical-blue/20 hover:bg-medical-blue/30 border border-medical-blue/30 text-medical-blue text-xs font-semibold flex items-center gap-2 transition disabled:opacity-40 z-10"
        >
          {isChecking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Run Live Safety Audit
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left Medications List from User Profile */}
        <div className="lg:col-span-2 glass-panel p-6 rounded-2xl space-y-4">
          <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider">
            Active Medications ({medications.length})
          </h3>

          {medications.length === 0 ? (
            <div className="p-6 rounded-xl bg-white/3 border border-white/5 text-center text-xs text-slate-400">
              No active medications listed in your profile.
            </div>
          ) : (
            <div className="space-y-2.5">
              {medications.map((med, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedDrug(idx)}
                  className={cn(
                    'w-full text-left p-3.5 rounded-xl border flex items-center justify-between text-xs transition duration-200',
                    selectedDrug === idx ? 'border-medical-blue bg-white/5' : 'border-white/5 hover:border-white/10'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-medical-blue">
                      <Pill className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-white">{med}</h4>
                      <span className="text-[10px] text-slate-500">From your profile</span>
                    </div>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Live Agentic Interaction Checker */}
        <div className="lg:col-span-3 glass-panel p-6 rounded-2xl space-y-5">
          <div>
            <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider">
              Check New Medication Against Profile
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Enter any medication name to check for allergies, drug-drug interactions, or condition contraindications.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (candidateDrug.trim()) runSafetyAudit(candidateDrug);
            }}
            className="flex gap-2.5"
          >
            <input
              type="text"
              value={candidateDrug}
              onChange={(e) => setCandidateDrug(e.target.value)}
              placeholder="e.g. Ibuprofen, Amoxicillin, Aspirin..."
              className="glass-input flex-1 px-4 py-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={isChecking || !candidateDrug.trim()}
              className="px-4 py-2.5 rounded-xl bg-medical-teal/20 hover:bg-medical-teal/30 border border-medical-teal/30 text-medical-teal text-xs font-semibold transition disabled:opacity-40"
            >
              {isChecking ? 'Checking...' : 'Check Safety'}
            </button>
          </form>

          {errorMsg && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {agentReport ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-medical-teal" />
                  Medication Agent Result ({agentReport.provider})
                </span>
                <span
                  className={cn(
                    'text-[10px] font-mono px-2 py-0.5 rounded-full border',
                    agentReport.urgency === 'Attention' || agentReport.urgency === 'Critical SOS'
                      ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                      : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                  )}
                >
                  {agentReport.urgency}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-white/3 border border-white/5 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                {agentReport.finalResponse}
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-white/3 border border-white/5 text-center text-xs text-slate-400">
              Click <strong>Run Live Safety Audit</strong> or enter a medication above to run real interaction checks.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
