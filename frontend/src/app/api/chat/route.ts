import { NextResponse } from 'next/server';
import { runAgenticWorkflow } from '@/backend/agentic/orchestrator';
import { UserProfileContext } from '@/backend/agentic/types';

export async function POST(req: Request) {
  try {
    const { messages, language, userProfile } = (await req.json()) as {
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
      language?: string;
      userProfile?: UserProfileContext;
    };

    const safeMessages = Array.isArray(messages) ? messages : [];
    const lastUserMsg =
      [...safeMessages].reverse().find((m) => m.role === 'user')?.content ||
      'Hello';

    const result = await runAgenticWorkflow({
      goal: lastUserMsg,
      messages: safeMessages,
      userProfile,
      language: language || 'English',
      maxSteps: 2,
    });

    return NextResponse.json({
      content: result.finalResponse,
      translation: result.translation,
      agentTrace: {
        provider: result.provider,
        urgency: result.urgency,
        agentsInvoked: result.agentsInvoked,
        toolsUsed: result.toolsUsed,
        steps: result.steps,
        totalDurationMs: result.totalDurationMs,
      },
      clientActions: result.clientActions,
    });
  } catch (error: unknown) {
    console.error('Error in /api/chat:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        content: `Sorry, I encountered an error while communicating with the Agentic AI service: ${message}`,
        translation: null,
      },
      { status: 500 }
    );
  }
}
