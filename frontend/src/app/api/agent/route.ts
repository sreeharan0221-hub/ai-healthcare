import { NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { dbGetProfile } from '@/backend/db/mongodb';
import { runAgenticWorkflow } from '@/backend/agentic/orchestrator';
import { AgentId, UserProfileContext } from '@/backend/agentic/types';
import { getServerSession } from '@/frontend/lib/server-session';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      goal?: string;
      focusAgent?: AgentId;
      language?: string;
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
      userProfile?: UserProfileContext;
      maxSteps?: number;
    };
    const goal = String(body.goal || '').trim();
    const focusAgent = body.focusAgent;
    const language = body.language ? String(body.language) : 'English';
    const messages = Array.isArray(body.messages) ? body.messages : undefined;
    let userProfile: UserProfileContext | undefined = body.userProfile;

    if (!goal && (!messages || messages.length === 0)) {
      return NextResponse.json(
        { error: 'Please provide a goal or message for the agentic swarm.' },
        { status: 400 }
      );
    }

    // Attempt to hydrate user profile from Google/Credentials session or Clerk + MongoDB
    try {
      const session = await getServerSession();
      let email = session?.email;
      let fallbackName = session?.name;

      if (!email) {
        const user = await currentUser();
        email = user?.emailAddresses?.[0]?.emailAddress;
        fallbackName = user?.fullName || user?.username || fallbackName;
      }

      if (email) {
        const dbProfile = (await dbGetProfile(email)) as {
          name?: string;
          age?: number;
          weight?: number;
          height?: number;
          blood_group?: string;
          allergies?: string[];
          medications?: string[];
          conditions?: string[];
          goals?: string[];
        } | null;
        if (dbProfile) {
          userProfile = {
            name: dbProfile.name || fallbackName || userProfile?.name || 'User',
            email,
            age: dbProfile.age ?? userProfile?.age,
            weight: dbProfile.weight ?? userProfile?.weight,
            height: dbProfile.height ?? userProfile?.height,
            bloodGroup: dbProfile.blood_group || userProfile?.bloodGroup || 'Unknown',
            allergies: dbProfile.allergies || userProfile?.allergies || [],
            medications: dbProfile.medications || userProfile?.medications || [],
            conditions: dbProfile.conditions || userProfile?.conditions || [],
            goals: dbProfile.goals || userProfile?.goals || [],
          };
        } else {
          userProfile = {
            ...userProfile,
            name: userProfile?.name || fallbackName || 'User',
            email,
          };
        }
      }
    } catch {
      // Ignore auth lookup errors in unauthenticated calls
    }

    const effectiveGoal =
      goal ||
      [...(messages || [])].reverse().find((m) => m.role === 'user')?.content ||
      'Run full health safety check';

    const result = await runAgenticWorkflow({
      goal: effectiveGoal,
      messages,
      userProfile,
      language,
      focusAgent,
      maxSteps: typeof body.maxSteps === 'number' ? Math.min(body.maxSteps, 6) : 5,
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error('Error in /api/agent:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Agentic workflow failed: ${message}` },
      { status: 500 }
    );
  }
}
