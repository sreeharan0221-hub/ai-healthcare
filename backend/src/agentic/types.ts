export type AgentId =
  | 'coordinator'
  | 'blood'
  | 'medication'
  | 'cardiac'
  | 'prediction'
  | 'document'
  | 'translation'
  | 'emergency';

export interface UserProfileContext {
  name?: string;
  email?: string;
  age?: number;
  weight?: number;
  height?: number;
  bloodGroup?: string;
  allergies?: string[];
  medications?: string[];
  conditions?: string[];
  goals?: string[];
}

export interface AgentStep {
  stepNumber: number;
  agentId: AgentId;
  agentName: string;
  phase: 'plan' | 'tool_call' | 'delegation' | 'synthesis';
  thought: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  toolResult?: unknown;
  status: 'completed' | 'warning' | 'error';
  durationMs: number;
  timestamp: string;
}

export interface ClientAction {
  type: 'BOOK_APPOINTMENT' | 'EMERGENCY_ALERT' | 'NAVIGATE';
  payload: Record<string, unknown>;
}

export interface AgentRunResult {
  goal: string;
  finalResponse: string;
  translation: string | null;
  steps: AgentStep[];
  agentsInvoked: AgentId[];
  toolsUsed: string[];
  clientActions: ClientAction[];
  provider: 'gemini' | 'grok' | 'groq' | 'openrouter' | 'local-agentic-engine';
  urgency: 'Normal' | 'Attention' | 'Critical SOS';
  totalDurationMs: number;
}

export interface ToolParameterSchema {
  type: 'OBJECT';
  properties: Record<
    string,
    {
      type: 'STRING' | 'NUMBER' | 'BOOLEAN' | 'ARRAY';
      description: string;
      items?: { type: 'STRING' };
      enum?: string[];
    }
  >;
  required?: string[];
}

export interface AgentToolDefinition {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
}
