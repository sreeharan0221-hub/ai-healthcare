import { writeLog } from '@/backend/services/splunk-server';
import {
  AGENT_REGISTRY,
  AGENT_TOOLS,
  executeAgentTool,
  ToolExecutionContext,
} from './tools';
import {
  AgentId,
  AgentRunResult,
  AgentStep,
  ClientAction,
  UserProfileContext,
} from './types';

export interface RunAgenticOptions {
  goal: string;
  messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  userProfile?: UserProfileContext;
  language?: string;
  focusAgent?: AgentId;
  maxSteps?: number;
}

interface GeminiPart {
  text?: string;
  functionCall?: {
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: { result: Record<string, unknown> };
  };
}

interface GeminiTurn {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface OpenAIToolCall {
  id: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: OpenAIToolCall[];
  tool_call_id?: string;
}

function matchesTargetLanguageScript(text: string, language?: string): boolean {
  if (!language) return true;
  switch (language) {
    case 'Hindi':
    case 'Marathi':
      return /[\u0900-\u097F]/.test(text);
    case 'Telugu':
      return /[\u0C00-\u0C7F]/.test(text);
    case 'Tamil':
      return /[\u0B80-\u0BFF]/.test(text);
    case 'Kannada':
      return /[\u0C80-\u0CFF]/.test(text);
    case 'English':
      return !/[\u0900-\u0DFF]/.test(text);
    default:
      return true;
  }
}

function buildSystemPrompt(
  profile?: UserProfileContext,
  focusAgent?: AgentId,
  language?: string
): string {
  const targetLang = language || 'English';
  const focusNote =
    focusAgent && focusAgent !== 'coordinator' && AGENT_REGISTRY[focusAgent]
      ? `\nPRIORITY FOCUS AGENT: You are specifically leading with the **${AGENT_REGISTRY[focusAgent].name}** (${AGENT_REGISTRY[focusAgent].specialty}). Start by delegating or running tools relevant to this agent, then collaborate with other agents if needed.`
      : '';

  const profileSummary = profile
    ? `Patient Context ALREADY PROVIDED (do NOT call get_patient_profile unless upcoming appointments are needed): Name=${profile.name || 'User'}, BloodGroup=${profile.bloodGroup || 'Unknown'}, Conditions=[${(profile.conditions || []).join(', ') || 'None'}], Allergies=[${(profile.allergies || []).join(', ') || 'None'}], Meds=[${(profile.medications || []).join(', ') || 'None'}].`
    : 'Patient Context Hint: Not supplied directly; call get_patient_profile if needed.';

  const langRule = `\nSTRICT OUTPUT LANGUAGE RULE: Regardless of what language earlier messages in the conversation used, you MUST write your ENTIRE final response ONLY in ${targetLang} (using natural native script for ${targetLang}, keeping brand/medication names clear). NEVER reply in a different language from ${targetLang}.`;

  return `You are the HealthTwin Guardian **Swarm Coordinator Agent**, an autonomous multi-agent medical safety & health operations orchestrator.

${profileSummary}${focusNote}

AVAILABLE SPECIALIST AGENTS & TOOLS:
You do NOT guess patient data, Splunk logs, drug interactions, or hospital listings when tools can check them directly.
Instead, use an autonomous Plan -> Act -> Observe -> Synthesize workflow:
1. For simple greetings (e.g., "hi", "hello", "namaste") with no health question, reply warmly and concisely in ${targetLang} asking how you can help—skip unnecessary tool calls.
2. Otherwise, call relevant tools (\`get_patient_profile\`, \`check_drug_interactions\`, \`query_splunk_telemetry\`, \`get_wellness_trends\`, \`find_nearby_hospitals\`, \`delegate_to_specialist_agent\`, or \`log_clinical_event\`) to gather real evidence.
3. Only call \`book_appointment\` when the user explicitly asks to book/schedule an appointment or confirms a booking.
4. Keep tool calls focused (typically 1-3 steps). Never fabricate tool output.
5. In your final response, summarize concrete findings clearly and remind the user that this AI guidance does not replace a licensed physician.${langRule}`;
}

function detectUrgency(text: string, steps: AgentStep[]): 'Normal' | 'Attention' | 'Critical SOS' {
  const lower = text.toLowerCase();
  if (
    lower.includes('chest pain') ||
    lower.includes("can't breathe") ||
    lower.includes('difficulty breathing') ||
    lower.includes('stroke') ||
    lower.includes('critical sos') ||
    lower.includes('emergency sos')
  ) {
    return 'Critical SOS';
  }
  if (steps.some((s) => s.status === 'warning' || s.status === 'error')) {
    return 'Attention';
  }
  return 'Normal';
}

async function translateTextIfNeeded(
  text: string,
  language: string | undefined,
  agentsInvoked: Set<AgentId>,
  steps: AgentStep[],
  forceTranslate = false
): Promise<string | null> {
  if (!language || (language === 'English' && !forceTranslate)) return null;
  agentsInvoked.add('translation');
  const start = Date.now();

  const geminiKey = process.env.GEMINI_API_KEY;
  const xaiKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;
  const openrouterKey = process.env.OPENROUTER_API_KEY;

  let translated: string | null = null;
  const prompt = `Translate the following medical assistant response accurately and naturally into ${language}. Preserve formatting and numbers. Return only the translated text.\n\n${text}`;

  try {
    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
          signal: AbortSignal.timeout(8000),
        }
      );
      if (res.ok) {
        const data = await res.json();
        translated = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
      }
    } else if (xaiKey) {
      const res = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${xaiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'grok-3-mini',
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        translated = data.choices?.[0]?.message?.content?.trim() || null;
      }
    } else if (groqKey) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        translated = data.choices?.[0]?.message?.content?.trim() || null;
      }
    } else if (openrouterKey) {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openrouterKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'openrouter/auto',
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        translated = data.choices?.[0]?.message?.content?.trim() || null;
      }
    }
  } catch (err) {
    console.warn('Translation Agent failed:', err);
  }

  steps.push({
    stepNumber: steps.length + 1,
    agentId: 'translation',
    agentName: AGENT_REGISTRY.translation.name,
    phase: 'synthesis',
    thought: `Translating clinical synthesis into ${language}.`,
    toolName: 'translate_response',
    toolArgs: { targetLanguage: language },
    toolResult: { translated: Boolean(translated) },
    status: translated ? 'completed' : 'warning',
    durationMs: Date.now() - start,
    timestamp: new Date().toISOString(),
  });

  return translated;
}

async function runGeminiAgentLoop(
  apiKey: string,
  options: RunAgenticOptions,
  ctx: ToolExecutionContext,
  steps: AgentStep[]
): Promise<string | null> {
  const maxSteps = options.maxSteps ?? 3;
  const geminiModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
  const systemPrompt = buildSystemPrompt(options.userProfile, options.focusAgent, options.language);

  const targetLang = options.language || 'English';
  const conversationTurns: GeminiTurn[] =
    options.messages && options.messages.length > 0
      ? options.messages
          .slice(-6)
          .filter((_, idx, arr) => {
            const firstUser = arr.findIndex((m) => m.role === 'user');
            return firstUser === -1 ? true : idx >= firstUser;
          })
          .map((m, idx, arr) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [
              {
                text:
                  idx === arr.length - 1 && m.role === 'user'
                    ? `${m.content}\n\n[System note: Reply ONLY in ${targetLang}.]`
                    : m.content,
              },
            ],
          }))
      : [{ role: 'user', parts: [{ text: `${options.goal}\n\n[System note: Reply ONLY in ${targetLang}.]` }] }];

  const contents: GeminiTurn[] = [...conversationTurns];
  const functionDeclarations = AGENT_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));

  const callModel = async (body: Record<string, unknown>) => {
    for (const model of geminiModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(9000),
        });
        if (res.ok) return res;
        console.warn(`Gemini (${model}) returned ${res.status}`);
      } catch (err) {
        console.warn(`Gemini (${model}) request failed:`, err instanceof Error ? err.message : err);
      }
    }
    return null;
  };

  for (let turn = 0; turn < maxSteps; turn++) {
    const res = await callModel({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      tools: [{ functionDeclarations }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 650 },
    });

    if (!res) {
      return null;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
    };
    const candidateParts = data.candidates?.[0]?.content?.parts || [];
    if (candidateParts.length === 0) return null;

    const functionCalls = candidateParts.filter((p) => Boolean(p.functionCall));
    const textParts = candidateParts
      .filter((p) => typeof p.text === 'string')
      .map((p) => p.text || '')
      .join('\n')
      .trim();

    if (functionCalls.length === 0) {
      if (textParts) {
        steps.push({
          stepNumber: steps.length + 1,
          agentId: 'coordinator',
          agentName: AGENT_REGISTRY.coordinator.name,
          phase: 'synthesis',
          thought: 'Synthesizing tool observations and specialist agent reports into final guidance.',
          status: 'completed',
          durationMs: 0,
          timestamp: new Date().toISOString(),
        });
        return textParts;
      }
      return null;
    }

    contents.push({ role: 'model', parts: candidateParts });

    const executedTools = await Promise.all(
      functionCalls
        .filter((part): part is GeminiPart & { functionCall: NonNullable<GeminiPart['functionCall']> } =>
          Boolean(part.functionCall)
        )
        .map(async (part) => {
          const { name, args } = part.functionCall;
          const tStart = Date.now();
          const exec = await executeAgentTool(name, args, ctx);
          return { name, args, exec, durationMs: Date.now() - tStart };
        })
    );

    const functionResponses: GeminiPart[] = [];
    for (const item of executedTools) {
      const phase = item.name === 'delegate_to_specialist_agent' ? 'delegation' : 'tool_call';
      steps.push({
        stepNumber: steps.length + 1,
        agentId: item.exec.agentId,
        agentName: AGENT_REGISTRY[item.exec.agentId].name,
        phase,
        thought:
          textParts ||
          (phase === 'delegation'
            ? `Delegating task to ${AGENT_REGISTRY[item.exec.agentId].name}.`
            : `Executing tool ${item.name} to gather live clinical/system evidence.`),
        toolName: item.name,
        toolArgs: item.args || {},
        toolResult: item.exec.result,
        status: item.exec.status,
        durationMs: item.durationMs,
        timestamp: new Date().toISOString(),
      });

      functionResponses.push({
        functionResponse: {
          name: item.name,
          response: { result: item.exec.result },
        },
      });
    }

    contents.push({ role: 'user', parts: functionResponses });
  }

  const finalRes = await callModel({
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [
      ...contents,
      {
        role: 'user',
        parts: [{ text: 'Summarize your findings and provide the final response now.' }],
      },
    ],
  });
  if (finalRes && finalRes.ok) {
    const finalData = (await finalRes.json()) as {
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
    };
    const finalText = finalData.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('\n')
      .trim();
    if (finalText) return finalText;
  }

  return null;
}

function convertSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...schema };
  if (typeof copy.type === 'string') {
    copy.type = copy.type.toLowerCase();
  }
  if (copy.properties && typeof copy.properties === 'object') {
    const nextProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(copy.properties as Record<string, unknown>)) {
      nextProps[k] = typeof v === 'object' && v !== null ? convertSchema(v as Record<string, unknown>) : v;
    }
    copy.properties = nextProps;
  }
  if (copy.items && typeof copy.items === 'object') {
    copy.items = convertSchema(copy.items as Record<string, unknown>);
  }
  return copy;
}

function toOpenAITools() {
  return AGENT_TOOLS.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: convertSchema(t.parameters as unknown as Record<string, unknown>),
    },
  }));
}

async function runOpenAICompatibleAgentLoop(
  endpoint: string,
  apiKey: string,
  model: string,
  extraHeaders: Record<string, string>,
  options: RunAgenticOptions,
  ctx: ToolExecutionContext,
  steps: AgentStep[]
): Promise<string | null> {
  const maxSteps = options.maxSteps ?? 5;
  const systemPrompt = buildSystemPrompt(options.userProfile, options.focusAgent, options.language);
  const tools = toOpenAITools();

  const targetLang = options.language || 'English';
  const history: OpenAIMessage[] =
    options.messages && options.messages.length > 0
      ? options.messages.slice(-6).map((m, idx, arr) => ({
          role: m.role,
          content:
            idx === arr.length - 1 && m.role === 'user'
              ? `${m.content}\n\n[System note: Reply ONLY in ${targetLang}.]`
              : m.content,
        }))
      : [{ role: 'user', content: `${options.goal}\n\n[System note: Reply ONLY in ${targetLang}.]` }];

  const messages: OpenAIMessage[] = [{ role: 'system', content: systemPrompt }, ...history];

  for (let turn = 0; turn < maxSteps; turn++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
      body: JSON.stringify({
        model,
        messages,
        tools,
        tool_choice: 'auto',
        temperature: 0.2,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn(`OpenAI-compatible agentic turn ${turn} (${model}) failed: ${res.status} - ${errText}`);
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: OpenAIMessage }>;
    };
    const message = data.choices?.[0]?.message;
    if (!message) return null;

    const toolCalls = message.tool_calls || [];
    if (toolCalls.length === 0) {
      if (message.content) {
        steps.push({
          stepNumber: steps.length + 1,
          agentId: 'coordinator',
          agentName: AGENT_REGISTRY.coordinator.name,
          phase: 'synthesis',
          thought: 'Synthesizing multi-agent findings into final guidance.',
          status: 'completed',
          durationMs: 0,
          timestamp: new Date().toISOString(),
        });
        return message.content;
      }
      return null;
    }

    messages.push(message);

    for (const call of toolCalls) {
      const fnName = call.function?.name || '';
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
      } catch {
        parsedArgs = {};
      }

      const tStart = Date.now();
      const exec = await executeAgentTool(fnName, parsedArgs, ctx);
      const durationMs = Date.now() - tStart;
      const phase = fnName === 'delegate_to_specialist_agent' ? 'delegation' : 'tool_call';

      steps.push({
        stepNumber: steps.length + 1,
        agentId: exec.agentId,
        agentName: AGENT_REGISTRY[exec.agentId].name,
        phase,
        thought:
          message.content ||
          (phase === 'delegation'
            ? `Delegating task to ${AGENT_REGISTRY[exec.agentId].name}.`
            : `Executing tool ${fnName}.`),
        toolName: fnName,
        toolArgs: parsedArgs,
        toolResult: exec.result,
        status: exec.status,
        durationMs,
        timestamp: new Date().toISOString(),
      });

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(exec.result),
      });
    }
  }

  return null;
}

async function runLocalAgenticFallback(
  options: RunAgenticOptions,
  ctx: ToolExecutionContext,
  steps: AgentStep[]
): Promise<string> {
  const goalLower = options.goal.toLowerCase();
  const focus = options.focusAgent;

  const runToolStep = async (
    thought: string,
    toolName: string,
    toolArgs: Record<string, unknown>,
    phase: AgentStep['phase'] = 'tool_call'
  ) => {
    const start = Date.now();
    const exec = await executeAgentTool(toolName, toolArgs, ctx);
    steps.push({
      stepNumber: steps.length + 1,
      agentId: exec.agentId,
      agentName: AGENT_REGISTRY[exec.agentId].name,
      phase,
      thought,
      toolName,
      toolArgs,
      toolResult: exec.result,
      status: exec.status,
      durationMs: Date.now() - start,
      timestamp: new Date().toISOString(),
    });
    return exec.result;
  };

  const profileRes = await runToolStep(
    'Loading patient profile, chronic conditions, allergies, and active medications.',
    'get_patient_profile',
    { includeAppointments: true },
    'plan'
  );
  const p = profileRes.profile as { name: string; conditions?: string[] };
  const findings: string[] = [];

  const commonDrugs = [
    'ibuprofen',
    'aspirin',
    'lisinopril',
    'metoprolol',
    'atorvastatin',
    'metformin',
    'amoxicillin',
    'penicillin',
    'pseudoephedrine',
    'prednisone',
    'warfarin',
    'acetaminophen',
    'paracetamol',
  ];
  const mentionedDrugs = commonDrugs.filter((d) => goalLower.includes(d));

  const isFullSwarmAudit =
    goalLower.includes('full') ||
    goalLower.includes('audit') ||
    goalLower.includes('swarm') ||
    goalLower.includes('all');

  if (
    focus === 'medication' ||
    isFullSwarmAudit ||
    mentionedDrugs.length > 0 ||
    goalLower.includes('med') ||
    goalLower.includes('drug') ||
    goalLower.includes('pill') ||
    goalLower.includes('allerg') ||
    goalLower.includes('conflict') ||
    goalLower.includes('interaction')
  ) {
    const medRes = await runToolStep(
      `Evaluating medication safety and allergy cross-checks${mentionedDrugs.length ? ` for ${mentionedDrugs.join(', ')}` : ''}.`,
      'check_drug_interactions',
      mentionedDrugs.length > 0 ? { medicationsToCheck: mentionedDrugs } : {},
      'tool_call'
    );

    const evaluated = (medRes.evaluatedMedications as string[]) || [];
    const allergyConflicts = (medRes.allergyConflicts as Array<{ medication: string; allergy: string }>) || [];
    const drugInteractions = (medRes.drugInteractions as Array<{ drugs: string[]; severity: string; description: string }>) || [];
    const conditionWarnings = (medRes.conditionWarnings as Array<{ medication: string; condition: string; severity: string; description: string }>) || [];

    findings.push(
      `**Medication Agent** (${String(medRes.overallRisk)} Risk): Checked [${evaluated.join(', ') || 'None'}]. Allergy conflicts: ${allergyConflicts.length}, Drug interactions: ${drugInteractions.length}, Condition warnings: ${conditionWarnings.length}.`
    );

    if (allergyConflicts.length > 0) {
      findings.push(
        `CRITICAL ALLERGY ALERT: ${allergyConflicts.map((c) => `${c.medication} conflicts with ${c.allergy} allergy`).join('; ')}.`
      );
    }
    if (drugInteractions.length > 0) {
      findings.push(
        `Drug Interactions: ${drugInteractions.map((d) => `${d.drugs.join(' + ')} (${d.severity}): ${d.description}`).join(' | ')}`
      );
    }
    if (conditionWarnings.length > 0) {
      findings.push(
        `Condition Warnings: ${conditionWarnings.map((w) => `${w.medication} vs ${w.condition} (${w.severity}): ${w.description}`).join(' | ')}`
      );
    }
  }

  if (focus === 'cardiac' || isFullSwarmAudit || goalLower.includes('heart') || goalLower.includes('cardiac') || goalLower.includes('bp') || goalLower.includes('pressure')) {
    const cardiacRes = await runToolStep(
      'Delegating cardiovascular evaluation to Cardiac Agent.',
      'delegate_to_specialist_agent',
      { agentId: 'cardiac', task: 'Evaluate cardiac risk, blood pressure medications, and biometric telemetry.' },
      'delegation'
    );
    const cardiacMeds = (cardiacRes.activeCardiacMeds as string[]) || [];
    findings.push(
      `**Cardiac Agent**: Risk profile is **${String(cardiacRes.cardiacRiskProfile)}**. Active cardiac meds: [${cardiacMeds.join(', ') || 'None'}]. ${String(cardiacRes.recommendation)}`
    );
  }

  if (focus === 'blood' || isFullSwarmAudit || goalLower.includes('blood') || goalLower.includes('glucose') || goalLower.includes('lab')) {
    const bloodRes = await runToolStep(
      'Delegating lab biomarker evaluation to Blood Report Agent.',
      'delegate_to_specialist_agent',
      { agentId: 'blood', task: 'Assess blood group, glycemic risk, and recommended lab panels.' },
      'delegation'
    );
    const panels = (bloodRes.recommendedPanels as string[]) || [];
    findings.push(
      `**Blood Report Agent**: Blood group **${String(bloodRes.bloodGroup)}**. Recommended panels: ${panels.join(', ')}.`
    );
  }

  if (
    focus === 'prediction' ||
    isFullSwarmAudit ||
    goalLower.includes('wellness') ||
    goalLower.includes('sleep') ||
    goalLower.includes('step') ||
    goalLower.includes('water') ||
    goalLower.includes('hydrat') ||
    goalLower.includes('predict')
  ) {
    const wellnessRes = await runToolStep(
      'Analyzing 7-day wellness logs (steps, hydration, sleep) via Prediction Agent.',
      'get_wellness_trends',
      { days: 7 },
      'tool_call'
    );
    const avg = wellnessRes.averages as { avgSteps: number; avgWaterMl: number; avgSleepHours: number };
    const riskFlags = (wellnessRes.riskFlags as string[]) || [];
    findings.push(
      `**Prediction Agent** (${String(wellnessRes.daysAnalyzed)}-day average): ${avg.avgSteps} steps/day, ${avg.avgWaterMl} mL water/day, ${avg.avgSleepHours} hrs sleep/night.${riskFlags.length ? ` Flags: ${riskFlags.join('; ')}.` : ' All lifestyle metrics on target.'}`
    );
  }

  if (
    focus === 'document' ||
    isFullSwarmAudit ||
    goalLower.includes('splunk') ||
    goalLower.includes('log') ||
    goalLower.includes('telemetry') ||
    goalLower.includes('anomal') ||
    goalLower.includes('scan')
  ) {
    const splunkRes = await runToolStep(
      'Querying Splunk observability log store for recent system events and high-severity alerts.',
      'query_splunk_telemetry',
      { splQuery: 'index=healthtwin', limit: 15 },
      'tool_call'
    );
    findings.push(
      `**Medical Document / Splunk Agent**: Scanned ${String(splunkRes.totalMatched)} log events (${String(splunkRes.highOrWarningCount)} warning/high/critical events detected).`
    );
  }

  const cityMatch = goalLower.match(/\b(mumbai|delhi|chennai|bengaluru|bangalore|hyderabad|pune|kolkata|patna|salem|hosur|coimbatore)\b/);
  if (
    focus === 'emergency' ||
    isFullSwarmAudit ||
    goalLower.includes('hospital') ||
    goalLower.includes('doctor') ||
    goalLower.includes('appoint') ||
    goalLower.includes('book') ||
    goalLower.includes('emergency') ||
    goalLower.includes('sos')
  ) {
    const specialty = goalLower.includes('cardio') || (p.conditions || []).some((c) => c.toLowerCase().includes('hypertension'))
      ? 'Cardiologist'
      : goalLower.includes('neuro')
        ? 'Neurologist'
        : 'General Physician';

    const hospRes = await runToolStep(
      'Searching hospital directory and verifying Emergency SOS readiness.',
      'find_nearby_hospitals',
      { city: cityMatch ? cityMatch[1] : '', specialty },
      'tool_call'
    );

    const hospitals = (hospRes.hospitals as Array<{ name: string; city: string }>) || [];
    const doctors = (hospRes.availableDoctors as string[]) || [];
    const hospNames = hospitals.slice(0, 3).map((h) => `${h.name} (${h.city})`).join(', ');
    findings.push(
      `**Emergency & Triage Agent**: Recommended specialty: **${String(hospRes.recommendedSpecialty)}** (${doctors.join(', ')}). ${String(hospRes.emergencyContactsCount)} SOS contact(s) configured. Top matched hospitals: ${hospNames || 'None found'}.`
    );

    if (goalLower.includes('book') && (goalLower.includes('appoint') || goalLower.includes('doctor') || goalLower.includes('visit'))) {
      const targetHospital = hospitals[0]?.name || 'Metro Health Memorial Hospital';
      const bookRes = await runToolStep(
        `Booking follow-up appointment with ${String(hospRes.recommendedSpecialty)} at ${targetHospital}.`,
        'book_appointment',
        {
          specialty: String(hospRes.recommendedSpecialty),
          doctorName: doctors[0],
          hospitalName: targetHospital,
        },
        'tool_call'
      );
      const appt = bookRes.appointment as { doctorName: string; specialty: string; hospitalName: string };
      findings.push(
        `**Appointment Confirmed**: ${appt.doctorName} (${appt.specialty}) at ${appt.hospitalName}.`
      );
    }
  }

  if (findings.length === 0) {
    const medRes = await runToolStep(
      'Running baseline Medication Agent safety verification against patient profile.',
      'delegate_to_specialist_agent',
      { agentId: 'medication', task: 'Verify current regimen safety.' },
      'delegation'
    );
    const predRes = await runToolStep(
      'Running baseline Prediction Agent wellness correlation check.',
      'delegate_to_specialist_agent',
      { agentId: 'prediction', task: 'Summarize 7-day wellness averages.' },
      'delegation'
    );
    const medFindings = medRes.findings as { overallRisk: string };
    const predFindings = predRes.findings as { averages: { avgSteps: number; avgSleepHours: number } };
    findings.push(
      `**Medication Agent**: Active regimen risk is **${medFindings.overallRisk}**.`,
      `**Prediction Agent**: 7-day average is ${predFindings.averages.avgSteps} steps/day, ${predFindings.averages.avgSleepHours}h sleep.`
    );
  }

  await runToolStep(
    'Recording completed multi-agent execution summary in Splunk Observability logs.',
    'log_clinical_event',
    {
      action: 'agentic_workflow_completed',
      summary: `Executed ${steps.length} steps for goal: ${options.goal.slice(0, 120)}`,
      severity: steps.some((s) => s.status === 'warning') ? 'Warning' : 'Success',
    },
    'synthesis'
  );

  return [
    `### Autonomous Swarm Report for ${p.name}`,
    `Executed **${steps.length} agentic steps** across **${ctx.agentsInvoked.size} specialized agents** for goal: *"${options.goal}"*`,
    '',
    ...findings.map((f) => `- ${f}`),
    '',
    `*Note: This multi-agent clinical safety summary is grounded in your profile and system logs. Always consult a licensed physician before changing medications.*`,
  ].join('\n');
}

export async function runAgenticWorkflow(options: RunAgenticOptions): Promise<AgentRunResult> {
  const workflowStart = Date.now();
  const steps: AgentStep[] = [];
  const clientActions: ClientAction[] = [];
  const agentsInvoked = new Set<AgentId>(['coordinator']);
  if (options.focusAgent) {
    agentsInvoked.add(options.focusAgent);
  }

  const ctx: ToolExecutionContext = {
    userProfile: options.userProfile,
    clientActions,
    agentsInvoked,
  };

  const geminiKey = process.env.GEMINI_API_KEY;
  const xaiKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;
  const openrouterKey = process.env.OPENROUTER_API_KEY;

  let finalResponse: string | null = null;
  let provider: AgentRunResult['provider'] = 'local-agentic-engine';

  if (geminiKey) {
    finalResponse = await runGeminiAgentLoop(geminiKey, options, ctx, steps);
    if (finalResponse) provider = 'gemini';
  }

  if (!finalResponse && xaiKey) {
    finalResponse = await runOpenAICompatibleAgentLoop(
      'https://api.x.ai/v1/chat/completions',
      xaiKey,
      'grok-3-mini',
      {},
      options,
      ctx,
      steps
    );
    if (finalResponse) provider = 'grok';
  }

  if (!finalResponse && groqKey) {
    finalResponse = await runOpenAICompatibleAgentLoop(
      'https://api.groq.com/openai/v1/chat/completions',
      groqKey,
      'llama-3.3-70b-versatile',
      {},
      options,
      ctx,
      steps
    );
    if (finalResponse) provider = 'groq';
  }

  if (!finalResponse && openrouterKey) {
    finalResponse = await runOpenAICompatibleAgentLoop(
      'https://openrouter.ai/api/v1/chat/completions',
      openrouterKey,
      'openrouter/auto',
      {
        'HTTP-Referer': 'https://healthtwin.guardian.ai',
        'X-Title': 'HealthTwin Guardian AI',
      },
      options,
      ctx,
      steps
    );
    if (finalResponse) provider = 'openrouter';
  }

  if (!finalResponse) {
    finalResponse = await runLocalAgenticFallback(options, ctx, steps);
    provider = 'local-agentic-engine';
  }

  // Enforce target language script: if LLM drifted to an earlier turn's language or fallback ran in English, translate now
  const scriptMatches = matchesTargetLanguageScript(finalResponse, options.language);
  let translation: string | null = null;
  if (!scriptMatches || (options.language && options.language !== 'English' && provider === 'local-agentic-engine')) {
    const translated = await translateTextIfNeeded(
      finalResponse,
      options.language,
      agentsInvoked,
      steps,
      !scriptMatches
    );
    if (translated) {
      finalResponse = translated;
      translation = options.language && options.language !== 'English' ? translated : null;
    }
  } else if (options.language && options.language !== 'English') {
    translation = finalResponse;
  }

  const urgency = detectUrgency(`${options.goal} ${finalResponse}`, steps);
  const toolsUsed = Array.from(
    new Set(steps.map((s) => s.toolName).filter((t): t is string => Boolean(t)))
  );
  const totalDurationMs = Date.now() - workflowStart;

  void writeLog({
    sourcetype: 'agent_diagnostics',
    source: 'healthtwin-agentic-orchestrator',
    host: 'healthtwin-backend',
    event: {
      action: 'swarm_mission_completed',
      goal: options.goal.slice(0, 160),
      provider,
      stepsCount: steps.length,
      agentsInvoked: Array.from(agentsInvoked),
      toolsUsed,
      urgency,
      totalDurationMs,
      severity: urgency === 'Critical SOS' ? 'Critical' : urgency === 'Attention' ? 'Warning' : 'Success',
    },
  });

  return {
    goal: options.goal,
    finalResponse,
    translation,
    steps,
    agentsInvoked: Array.from(agentsInvoked),
    toolsUsed,
    clientActions,
    provider,
    urgency,
    totalDurationMs,
  };
}
