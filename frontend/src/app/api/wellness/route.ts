import { NextResponse } from 'next/server';
import { ApiUserProfile, buildProfileContext, callGeminiJson } from '@/backend/services/gemini-helpers';

export async function POST(req: Request) {
  try {
    const { logs, userProfile } = (await req.json()) as {
      logs?: unknown[];
      userProfile?: ApiUserProfile;
    };

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured in .env.local' },
        { status: 500 }
      );
    }

    if (!logs || !Array.isArray(logs)) {
      return NextResponse.json(
        { error: 'Logs array is required' },
        { status: 400 }
      );
    }

    const profileContext = buildProfileContext(userProfile, 'User Profile');

    const systemPrompt = `You are the HealthTwin Wellness Coach.
The user provides their recent wellness logs (sleep, water, steps, mood) for the past few days.
Analyze their trends, evaluate hydration levels, check sleep recovery sufficiency, inspect step counts, and relate their mood to their vitals and conditions.

${profileContext}

CRITICAL RULES:
1. Provide highly encouraging, positive, and practical wellness advice.
2. If they have conditions like Hypertension, emphasize keeping water intake high and monitoring salt.
3. Your response MUST be valid JSON matching the following schema. Return only raw JSON, no markdown code block wraps.

JSON Schema:
{
  "summary": "A brief overview of their wellness status this week",
  "sleepInsight": "Evaluation of their sleep duration and quality, and tips for optimization",
  "hydrationInsight": "Evaluation of their water intake relative to target",
  "activityInsight": "Evaluation of their step counts and physical movement recommendations",
  "coachTips": ["Tip 1", "Tip 2", "Tip 3"]
}`;

    const parsed = await callGeminiJson(geminiKey, {
      contents: [{ role: 'user', parts: [{ text: `Here are my logs: ${JSON.stringify(logs)}` }] }],
      systemInstruction: { parts: [{ text: systemPrompt }] },
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            summary: { type: 'STRING' },
            sleepInsight: { type: 'STRING' },
            hydrationInsight: { type: 'STRING' },
            activityInsight: { type: 'STRING' },
            coachTips: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['summary', 'sleepInsight', 'hydrationInsight', 'activityInsight', 'coachTips'],
        },
      },
    });

    return NextResponse.json(parsed);
  } catch (error: unknown) {
    console.error('Error in wellness API route:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Wellness insight generation failed: ${message}` },
      { status: 502 }
    );
  }
}
