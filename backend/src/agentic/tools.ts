import { searchNearbyFacilities } from '@/backend/services/places';
import { queryLogs, writeLog } from '@/backend/services/splunk-server';
import {
  dbCreateAppointment,
  dbGetAppointments,
  dbGetEmergencyContacts,
  dbGetProfile,
  dbGetWellnessLogs,
} from '@/backend/db/mongodb';
import { AgentId, AgentToolDefinition, ClientAction, UserProfileContext } from './types';

export const AGENT_REGISTRY: Record<
  AgentId,
  { id: AgentId; name: string; role: string; specialty: string }
> = {
  coordinator: {
    id: 'coordinator',
    name: 'Swarm Coordinator Agent',
    role: 'Orchestrator & Planner',
    specialty: 'Multi-step reasoning, tool selection, and specialist delegation',
  },
  blood: {
    id: 'blood',
    name: 'Blood Report Agent',
    role: 'Clinical Biomarker Analyst',
    specialty: 'Lab panels, glucose/HbA1c, lipid & metabolic biomarker evaluation',
  },
  medication: {
    id: 'medication',
    name: 'Medication Agent',
    role: 'Pharmacovigilance Specialist',
    specialty: 'Drug-drug interactions, allergy cross-checks, and contraindications',
  },
  cardiac: {
    id: 'cardiac',
    name: 'Cardiac Agent',
    role: 'Cardiovascular Telemetry Analyst',
    specialty: 'Heart rate trends, blood pressure risks, and cardiac symptom triage',
  },
  prediction: {
    id: 'prediction',
    name: 'Prediction Agent',
    role: 'Preventive Risk Forecaster',
    specialty: 'Wellness patterns, sleep/hydration/step correlations, and longevity scoring',
  },
  document: {
    id: 'document',
    name: 'Medical Document Agent',
    role: 'Records & Observability Archivist',
    specialty: 'Splunk health log retrieval, audit trails, and document indexing',
  },
  translation: {
    id: 'translation',
    name: 'Translation Agent',
    role: 'Multilingual Patient Communicator',
    specialty: 'Translating clinical guidance accurately into regional languages',
  },
  emergency: {
    id: 'emergency',
    name: 'Emergency Agent',
    role: 'SOS & Hospital Triage Responder',
    specialty: 'Urgency assessment, hospital lookup, and emergency contact readiness',
  },
};

export const AGENT_TOOLS: AgentToolDefinition[] = [
  {
    name: 'get_patient_profile',
    description:
      'Retrieve the patient health profile including age, blood group, chronic conditions, allergies, active medications, and upcoming appointments.',
    parameters: {
      type: 'OBJECT',
      properties: {
        includeAppointments: {
          type: 'BOOLEAN',
          description: 'Whether to also fetch upcoming scheduled appointments.',
        },
      },
    },
  },
  {
    name: 'check_drug_interactions',
    description:
      'Cross-reference one or more proposed or active medications against the patient allergies, active medications, and medical conditions to detect conflicts or safety risks.',
    parameters: {
      type: 'OBJECT',
      properties: {
        medicationsToCheck: {
          type: 'ARRAY',
          description: 'List of drug or supplement names to evaluate (e.g. ["Ibuprofen", "Aspirin"]). If omitted, checks all active medications in the profile.',
          items: { type: 'STRING' },
        },
      },
    },
  },
  {
    name: 'query_splunk_telemetry',
    description:
      'Query the HealthTwin Splunk observability log store using SPL (Splunk Processing Language) to inspect recent biometric telemetry, medicine scan conflicts, emergency SOS events, or agent diagnostics.',
    parameters: {
      type: 'OBJECT',
      properties: {
        splQuery: {
          type: 'STRING',
          description:
            'SPL query string, e.g. "index=healthtwin sourcetype=medicine_scan", "index=healthtwin sourcetype=emergency_sos", or "index=healthtwin".',
        },
        limit: {
          type: 'NUMBER',
          description: 'Maximum number of matching recent events to return (default 15, max 30).',
        },
      },
      required: ['splQuery'],
    },
  },
  {
    name: 'get_wellness_trends',
    description:
      'Retrieve the patient recent wellness logs (daily steps, water intake in mL, sleep hours, mood) and compute summary averages and risk flags.',
    parameters: {
      type: 'OBJECT',
      properties: {
        days: {
          type: 'NUMBER',
          description: 'Number of recent days to summarize (default 7).',
        },
      },
    },
  },
  {
    name: 'find_nearby_hospitals',
    description:
      'Search the hospital directory and specialist doctors by city, state, or medical specialty.',
    parameters: {
      type: 'OBJECT',
      properties: {
        city: {
          type: 'STRING',
          description: 'City or state name to search hospitals in (e.g. "Chennai", "Mumbai", "Bengaluru", "Delhi").',
        },
        specialty: {
          type: 'STRING',
          description: 'Medical specialty needed (e.g. "Cardiologist", "General Physician", "Neurologist", "Dermatologist", "Orthopedic", "Pediatrician").',
        },
      },
    },
  },
  {
    name: 'book_appointment',
    description:
      'Schedule a clinical appointment for the patient with a recommended specialty, doctor, hospital, and date/time.',
    parameters: {
      type: 'OBJECT',
      properties: {
        specialty: {
          type: 'STRING',
          description: 'Doctor specialty (e.g. "Cardiologist", "General Physician").',
        },
        doctorName: {
          type: 'STRING',
          description: 'Doctor full name (e.g. "Dr. Sarah Mitchell").',
        },
        hospitalName: {
          type: 'STRING',
          description: 'Hospital or clinic name.',
        },
        appointmentTime: {
          type: 'STRING',
          description: 'ISO 8601 date-time string for the appointment.',
        },
      },
      required: ['specialty', 'hospitalName'],
    },
  },
  {
    name: 'delegate_to_specialist_agent',
    description:
      'Delegate a focused sub-task to a specialized HealthTwin agent (blood, medication, cardiac, prediction, document, or emergency) to perform domain-specific evaluation.',
    parameters: {
      type: 'OBJECT',
      properties: {
        agentId: {
          type: 'STRING',
          description: 'Target specialist agent ID.',
          enum: ['blood', 'medication', 'cardiac', 'prediction', 'document', 'emergency'],
        },
        task: {
          type: 'STRING',
          description: 'Clear diagnostic or analysis instruction for the specialist agent.',
        },
      },
      required: ['agentId', 'task'],
    },
  },
  {
    name: 'log_clinical_event',
    description:
      'Persist an agentic finding, warning, or diagnostic audit event to Splunk Observability logs.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          description: 'Short snake_case identifier of the finding or action.',
        },
        summary: {
          type: 'STRING',
          description: 'Concise clinical or operational summary to record.',
        },
        severity: {
          type: 'STRING',
          description: 'Severity level of the event.',
          enum: ['Info', 'Success', 'Warning', 'High', 'Critical'],
        },
      },
      required: ['action', 'summary', 'severity'],
    },
  },
];

interface InteractionRule {
  pair: [string, string];
  severity: 'High' | 'Moderate' | 'Mild';
  description: string;
  recommendation: string;
}

const KNOWN_INTERACTION_RULES: InteractionRule[] = [
  {
    pair: ['lisinopril', 'metoprolol'],
    severity: 'Moderate',
    description: 'Additive blood-pressure lowering effect; monitor for hypotension or dizziness.',
    recommendation: 'Monitor blood pressure daily and rise slowly from seated positions.',
  },
  {
    pair: ['aspirin', 'ibuprofen'],
    severity: 'High',
    description: 'Combined NSAIDs increase gastrointestinal bleeding risk and reduce aspirin cardioprotection.',
    recommendation: 'Avoid combining unless explicitly directed by a physician.',
  },
  {
    pair: ['aspirin', 'lisinopril'],
    severity: 'Mild',
    description: 'NSAIDs/high-dose aspirin can slightly blunt ACE-inhibitor antihypertensive effects.',
    recommendation: 'Low-dose aspirin (81mg) is generally acceptable; monitor BP.',
  },
  {
    pair: ['ibuprofen', 'lisinopril'],
    severity: 'High',
    description: 'NSAIDs with ACE inhibitors increase risk of acute kidney strain and reduced BP control.',
    recommendation: 'Consider acetaminophen after physician confirmation instead of NSAIDs.',
  },
  {
    pair: ['warfarin', 'aspirin'],
    severity: 'High',
    description: 'Significantly elevated bleeding risk when combining anticoagulants and antiplatelets.',
    recommendation: 'Requires immediate physician/pharmacist review before co-administration.',
  },
  {
    pair: ['metformin', 'alcohol'],
    severity: 'High',
    description: 'Increases risk of lactic acidosis and severe hypoglycemia.',
    recommendation: 'Avoid alcohol while on Metformin therapy.',
  },
];

const CONDITION_CONTRAINDICATIONS: Array<{
  conditionKeyword: string;
  drugKeyword: string;
  severity: 'High' | 'Moderate';
  description: string;
}> = [
  {
    conditionKeyword: 'hypertension',
    drugKeyword: 'pseudoephedrine',
    severity: 'High',
    description: 'Decongestants like pseudoephedrine can sharply elevate blood pressure in hypertensive patients.',
  },
  {
    conditionKeyword: 'hypertension',
    drugKeyword: 'ibuprofen',
    severity: 'Moderate',
    description: 'Regular NSAID use can raise blood pressure and counteract antihypertensives.',
  },
  {
    conditionKeyword: 'asthma',
    drugKeyword: 'propranolol',
    severity: 'High',
    description: 'Non-selective beta blockers can trigger bronchospasm in asthma patients.',
  },
  {
    conditionKeyword: 'asthma',
    drugKeyword: 'aspirin',
    severity: 'Moderate',
    description: 'Aspirin/NSAIDs may trigger aspirin-exacerbated respiratory disease in sensitive asthma patients.',
  },
  {
    conditionKeyword: 'diabetes',
    drugKeyword: 'prednisone',
    severity: 'High',
    description: 'Corticosteroids can cause significant blood glucose spikes in diabetic patients.',
  },
  {
    conditionKeyword: 'kidney',
    drugKeyword: 'ibuprofen',
    severity: 'High',
    description: 'NSAIDs can impair renal perfusion and worsen kidney function.',
  },
];

const SUPPORTED_SPECIALTIES = [
  'Cardiologist',
  'Dermatologist',
  'General Physician',
  'Pediatrician',
  'Neurologist',
  'Orthopedic',
];

interface DbProfileRecord {
  name?: string;
  age?: number;
  weight?: number;
  height?: number;
  blood_group?: string;
  allergies?: string[];
  medications?: string[];
  conditions?: string[];
  goals?: string[];
}

interface SplunkLogEntry {
  sourcetype?: string;
  event?: {
    severity?: string;
  };
}

interface WellnessEntry {
  date?: string;
  steps?: number;
  waterMl?: number;
  sleepHours?: number;
  mood?: string;
}

export interface ToolExecutionContext {
  userProfile?: UserProfileContext;
  clientActions: ClientAction[];
  agentsInvoked: Set<AgentId>;
}

export async function executeAgentTool(
  toolName: string,
  rawArgs: Record<string, unknown> | undefined,
  ctx: ToolExecutionContext
): Promise<{ result: Record<string, unknown>; agentId: AgentId; status: 'completed' | 'warning' | 'error' }> {
  const args = rawArgs || {};
  const profile: UserProfileContext = ctx.userProfile || {};
  const email = profile.email || 'guest@healthtwin.ai';

  switch (toolName) {
    case 'get_patient_profile': {
      let dbProfile: DbProfileRecord | null = null;
      if (profile.email) {
        try {
          dbProfile = (await dbGetProfile(profile.email)) as DbProfileRecord | null;
        } catch {
          dbProfile = null;
        }
      }

      const merged = {
        name: dbProfile?.name || profile.name || 'Patient',
        email,
        age: dbProfile?.age ?? profile.age ?? 32,
        weight: dbProfile?.weight ?? profile.weight ?? null,
        height: dbProfile?.height ?? profile.height ?? null,
        bloodGroup: dbProfile?.blood_group || profile.bloodGroup || 'Unknown',
        allergies: dbProfile?.allergies?.length ? dbProfile.allergies : profile.allergies || [],
        medications: dbProfile?.medications?.length ? dbProfile.medications : profile.medications || [],
        conditions: dbProfile?.conditions?.length ? dbProfile.conditions : profile.conditions || [],
        goals: dbProfile?.goals?.length ? dbProfile.goals : profile.goals || [],
      };

      let appointments: unknown[] = [];
      if (args.includeAppointments && profile.email) {
        try {
          appointments = (await dbGetAppointments(profile.email)) || [];
        } catch {
          appointments = [];
        }
      }

      return {
        agentId: 'coordinator',
        status: 'completed',
        result: {
          profile: merged,
          ...(args.includeAppointments ? { upcomingAppointments: appointments } : {}),
        },
      };
    }

    case 'check_drug_interactions': {
      ctx.agentsInvoked.add('medication');
      const activeMeds = profile.medications || [];
      const allergies = profile.allergies || [];
      const conditions = profile.conditions || [];
      const rawCandidate = args.medicationsToCheck;
      const candidateMeds: string[] =
        Array.isArray(rawCandidate) && rawCandidate.length > 0
          ? rawCandidate.map((m) => String(m))
          : activeMeds;

      const allCombined = Array.from(new Set([...activeMeds, ...candidateMeds]));
      const lowerCombined = allCombined.map((m) => m.toLowerCase());

      const allergyConflicts: Array<{ medication: string; allergy: string; severity: string }> = [];
      for (const med of candidateMeds) {
        const medLower = med.toLowerCase();
        for (const allergy of allergies) {
          const alLower = allergy.toLowerCase().trim();
          if (!alLower) continue;
          if (
            medLower.includes(alLower) ||
            alLower.includes(medLower) ||
            (alLower.includes('penicillin') && (medLower.includes('amoxicillin') || medLower.includes('ampicillin'))) ||
            (alLower.includes('sulfa') && medLower.includes('sulfamethoxazole')) ||
            (alLower.includes('nsaid') && (medLower.includes('ibuprofen') || medLower.includes('aspirin') || medLower.includes('naproxen')))
          ) {
            allergyConflicts.push({
              medication: med,
              allergy,
              severity: 'High',
            });
          }
        }
      }

      const drugInteractions: Array<{
        drugs: [string, string];
        severity: string;
        description: string;
        recommendation: string;
      }> = [];
      for (const rule of KNOWN_INTERACTION_RULES) {
        const [a, b] = rule.pair;
        const matchA = lowerCombined.find((m) => m.includes(a));
        const matchB = lowerCombined.find((m) => m.includes(b));
        if (matchA && matchB) {
          drugInteractions.push({
            drugs: [matchA, matchB],
            severity: rule.severity,
            description: rule.description,
            recommendation: rule.recommendation,
          });
        }
      }

      const conditionWarnings: Array<{
        condition: string;
        medication: string;
        severity: string;
        description: string;
      }> = [];
      for (const cond of conditions) {
        const condLower = cond.toLowerCase();
        for (const med of allCombined) {
          const medLower = med.toLowerCase();
          for (const rule of CONDITION_CONTRAINDICATIONS) {
            if (condLower.includes(rule.conditionKeyword) && medLower.includes(rule.drugKeyword)) {
              conditionWarnings.push({
                condition: cond,
                medication: med,
                severity: rule.severity,
                description: rule.description,
              });
            }
          }
        }
      }

      const hasHighRisk =
        allergyConflicts.length > 0 ||
        drugInteractions.some((d) => d.severity === 'High') ||
        conditionWarnings.some((c) => c.severity === 'High');

      return {
        agentId: 'medication',
        status: hasHighRisk ? 'warning' : 'completed',
        result: {
          evaluatedMedications: candidateMeds,
          activeRegimen: activeMeds,
          allergyConflicts,
          drugInteractions,
          conditionWarnings,
          overallRisk: hasHighRisk
            ? 'High'
            : drugInteractions.length > 0 || conditionWarnings.length > 0
              ? 'Moderate'
              : 'Low',
        },
      };
    }

    case 'query_splunk_telemetry': {
      ctx.agentsInvoked.add('document');
      const splQuery = String(args.splQuery || 'index=healthtwin');
      const limit = Math.min(Math.max(Number(args.limit) || 15, 1), 30);
      const rawResults = (await queryLogs(splQuery)) as SplunkLogEntry[];
      const isAggregated =
        splQuery.toLowerCase().includes('| stats') || splQuery.toLowerCase().includes('| timechart');
      const sliced = Array.isArray(rawResults) ? rawResults.slice(-limit) : [];

      const highSeverityCount = Array.isArray(rawResults)
        ? rawResults.filter((r) =>
            ['high', 'critical', 'warning'].includes(String(r?.event?.severity || '').toLowerCase())
          ).length
        : 0;

      return {
        agentId: 'document',
        status: highSeverityCount > 0 ? 'warning' : 'completed',
        result: {
          query: splQuery,
          totalMatched: Array.isArray(rawResults) ? rawResults.length : 0,
          isAggregated,
          highOrWarningCount: highSeverityCount,
          records: sliced,
        },
      };
    }

    case 'get_wellness_trends': {
      ctx.agentsInvoked.add('prediction');
      const days = Math.min(Math.max(Number(args.days) || 7, 1), 30);
      const logs = ((await dbGetWellnessLogs(email)) || []) as WellnessEntry[];
      const recent = logs.slice(0, days);

      const count = recent.length || 1;
      const avgSteps = Math.round(recent.reduce((acc, l) => acc + (Number(l.steps) || 0), 0) / count);
      const avgWaterMl = Math.round(recent.reduce((acc, l) => acc + (Number(l.waterMl) || 0), 0) / count);
      const avgSleepHours = Number(
        (recent.reduce((acc, l) => acc + (Number(l.sleepHours) || 0), 0) / count).toFixed(1)
      );

      const flags: string[] = [];
      if (avgSleepHours < 7) flags.push(`Low average sleep (${avgSleepHours} hrs/night; target >= 7.5h)`);
      if (avgWaterMl < 2000) flags.push(`Sub-optimal hydration (${avgWaterMl} mL/day; target >= 2,200 mL)`);
      if (avgSteps < 7000) flags.push(`Sedentary activity trend (${avgSteps} steps/day; target >= 8,000)`);

      return {
        agentId: 'prediction',
        status: flags.length > 0 ? 'warning' : 'completed',
        result: {
          daysAnalyzed: recent.length,
          averages: { avgSteps, avgWaterMl, avgSleepHours },
          riskFlags: flags,
          recentLogs: recent,
        },
      };
    }

    case 'find_nearby_hospitals': {
      ctx.agentsInvoked.add('emergency');
      const cityQuery = String(args.city || '').trim();
      const specialty = String(args.specialty || 'General Physician');
      const matchedSpecialtyKey =
        SUPPORTED_SPECIALTIES.find((s) => s.toLowerCase() === specialty.toLowerCase()) ||
        'General Physician';

      const livePlaces = cityQuery
        ? await searchNearbyFacilities({
            city: cityQuery,
            category: 'hospital',
            specialty: matchedSpecialtyKey,
            limit: 6,
          })
        : { facilities: [], center: null, city: '', provider: 'none' };

      let emergencyContacts: unknown[] = [];
      try {
        emergencyContacts = (await dbGetEmergencyContacts(email)) || [];
      } catch {
        emergencyContacts = [];
      }

      return {
        agentId: 'emergency',
        status: livePlaces.facilities.length > 0 || !cityQuery ? 'completed' : 'warning',
        result: {
          searchCity: livePlaces.city || cityQuery || 'Not specified',
          provider: livePlaces.provider,
          totalMatches: livePlaces.facilities.length,
          hospitals: livePlaces.facilities,
          recommendedSpecialty: matchedSpecialtyKey,
          departmentSlot: `On-Duty ${matchedSpecialtyKey} Specialist`,
          emergencyContactsCount: emergencyContacts.length,
        },
      };
    }

    case 'book_appointment': {
      ctx.agentsInvoked.add('emergency');
      const specialty = String(args.specialty || 'General Physician');
      const matchedSpecialtyKey =
        SUPPORTED_SPECIALTIES.find((s) => s.toLowerCase() === specialty.toLowerCase()) ||
        'General Physician';
      const doctorName =
        String(args.doctorName || '').trim() || `On-Duty ${matchedSpecialtyKey} Specialist`;
      const hospitalName = String(args.hospitalName || '').trim() || 'Selected Nearby Hospital';
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      tomorrow.setHours(10, 30, 0, 0);
      const appointmentTime = String(args.appointmentTime || tomorrow.toISOString());

      const apptPayload = {
        specialty: matchedSpecialtyKey,
        doctorName,
        hospitalName,
        appointmentTime,
        status: 'Confirmed',
      };

      const saved = await dbCreateAppointment(email, apptPayload);
      ctx.clientActions.push({
        type: 'BOOK_APPOINTMENT',
        payload: { email, appointment: saved || apptPayload },
      });

      await writeLog({
        sourcetype: 'agent_diagnostics',
        source: 'healthtwin-agentic-orchestrator',
        host: 'healthtwin-backend',
        event: {
          action: 'agent_booked_appointment',
          userEmail: email,
          specialty: matchedSpecialtyKey,
          doctorName,
          hospitalName,
          appointmentTime,
          severity: 'Success',
        },
      });

      return {
        agentId: 'emergency',
        status: 'completed',
        result: {
          booked: true,
          appointment: saved || apptPayload,
        },
      };
    }

    case 'delegate_to_specialist_agent': {
      const requestedId = String(args.agentId || 'cardiac') as AgentId;
      const agentId: AgentId = AGENT_REGISTRY[requestedId] ? requestedId : 'cardiac';
      ctx.agentsInvoked.add(agentId);
      const task = String(args.task || 'Run clinical check');

      const conditions = profile.conditions || [];
      const meds = profile.medications || [];
      const allergies = profile.allergies || [];

      if (agentId === 'medication') {
        const medEval = await executeAgentTool('check_drug_interactions', {}, ctx);
        return {
          agentId: 'medication',
          status: medEval.status,
          result: {
            delegatedAgent: AGENT_REGISTRY.medication.name,
            task,
            findings: medEval.result,
          },
        };
      }

      if (agentId === 'prediction') {
        const wellnessEval = await executeAgentTool('get_wellness_trends', { days: 7 }, ctx);
        return {
          agentId: 'prediction',
          status: wellnessEval.status,
          result: {
            delegatedAgent: AGENT_REGISTRY.prediction.name,
            task,
            findings: wellnessEval.result,
          },
        };
      }

      if (agentId === 'document') {
        const splunkEval = await executeAgentTool(
          'query_splunk_telemetry',
          { splQuery: 'index=healthtwin', limit: 15 },
          ctx
        );
        const records = Array.isArray(splunkEval.result.records)
          ? (splunkEval.result.records as SplunkLogEntry[])
          : [];
        return {
          agentId: 'document',
          status: splunkEval.status,
          result: {
            delegatedAgent: AGENT_REGISTRY.document.name,
            task,
            findings: {
              totalMatched: splunkEval.result.totalMatched,
              highOrWarningCount: splunkEval.result.highOrWarningCount,
              recentSourcetypes: Array.from(new Set(records.map((r) => r.sourcetype))),
            },
          },
        };
      }

      if (agentId === 'cardiac') {
        const telemetry = await queryLogs('index=healthtwin sourcetype=biometric_telemetry');
        const hasHypertension = conditions.some((c) => c.toLowerCase().includes('hypertension'));
        const onCardiacMeds = meds.filter((m) =>
          ['lisinopril', 'metoprolol', 'atorvastatin', 'aspirin', 'amlodipine'].some((k) =>
            m.toLowerCase().includes(k)
          )
        );
        return {
          agentId: 'cardiac',
          status: hasHypertension ? 'warning' : 'completed',
          result: {
            delegatedAgent: AGENT_REGISTRY.cardiac.name,
            task,
            cardiacRiskProfile: hasHypertension ? 'Elevated monitoring (Hypertension)' : 'Baseline',
            activeCardiacMeds: onCardiacMeds,
            biometricLogCount: Array.isArray(telemetry) ? telemetry.length : 0,
            recommendation: hasHypertension
              ? 'Keep sodium < 2,000 mg/day, monitor BP twice daily, and verify Lisinopril/Metoprolol adherence.'
              : 'Continue routine cardiovascular wellness tracking.',
          },
        };
      }

      if (agentId === 'blood') {
        const hasDiabetes = conditions.some((c) => c.toLowerCase().includes('diabet'));
        return {
          agentId: 'blood',
          status: hasDiabetes ? 'warning' : 'completed',
          result: {
            delegatedAgent: AGENT_REGISTRY.blood.name,
            task,
            bloodGroup: profile.bloodGroup || 'Unknown',
            glycemicRiskFlag: hasDiabetes,
            recommendedPanels: hasDiabetes
              ? ['HbA1c', 'Fasting Glucose', 'Lipid Panel', 'eGFR/Creatinine']
              : ['Complete Blood Count (CBC)', 'Comprehensive Metabolic Panel (CMP)', 'Lipid Panel'],
          },
        };
      }

      const contacts = (await dbGetEmergencyContacts(email).catch(() => [])) || [];
      const sosLogs = await queryLogs('index=healthtwin sourcetype=emergency_sos');
      return {
        agentId: 'emergency',
        status: 'completed',
        result: {
          delegatedAgent: AGENT_REGISTRY.emergency.name,
          task,
          sosContactsConfigured: contacts.length,
          recentSosEventsCount: Array.isArray(sosLogs) ? sosLogs.length : 0,
          bloodGroupReady: Boolean(profile.bloodGroup && profile.bloodGroup !== 'Unknown'),
          allergiesOnFile: allergies,
          readiness: contacts.length > 0 ? 'Ready' : 'Needs emergency contacts',
        },
      };
    }

    case 'log_clinical_event': {
      ctx.agentsInvoked.add('document');
      const severity = String(args.severity || 'Info');
      const writeRes = await writeLog({
        sourcetype: 'agent_diagnostics',
        source: 'healthtwin-agentic-orchestrator',
        host: 'healthtwin-backend',
        event: {
          action: String(args.action || 'agent_clinical_finding'),
          summary: String(args.summary || ''),
          userEmail: email,
          severity,
        },
      });
      return {
        agentId: 'document',
        status: severity === 'Warning' || severity === 'High' || severity === 'Critical' ? 'warning' : 'completed',
        result: {
          logged: true,
          ...writeRes,
        },
      };
    }

    default:
      return {
        agentId: 'coordinator',
        status: 'error',
        result: { error: `Unknown tool: ${toolName}` },
      };
  }
}
