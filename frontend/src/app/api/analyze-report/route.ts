import { NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { dbGetProfile } from '@/backend/db/mongodb';
import { getServerSession } from '@/frontend/lib/server-session';
import {
  ApiUserProfile,
  buildProfileContext,
  callGeminiJson,
  parseBase64DataUri,
} from '@/backend/services/gemini-helpers';

export async function POST(req: Request) {
  let userProfile: ApiUserProfile | null = null;
  let fileName = 'document.pdf';
  try {
    const body = (await req.json().catch(() => ({}))) as {
      file?: string;
      mimeType?: string;
      fileName?: string;
      userProfile?: ApiUserProfile;
    };
    const file = body.file;
    const mimeType = body.mimeType;
    fileName = body.fileName || 'document.pdf';
    userProfile = body.userProfile || null;

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured in .env.local' },
        { status: 500 }
      );
    }

    if (!file) {
      return NextResponse.json(
        { error: 'No document data provided' },
        { status: 400 }
      );
    }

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
        const dbProfile = (await dbGetProfile(email)) as ApiUserProfile | null;
        userProfile = {
          name: dbProfile?.name || fallbackName || userProfile?.name || 'User',
          email,
          bloodGroup: dbProfile?.blood_group || dbProfile?.bloodGroup || userProfile?.bloodGroup || 'Unknown',
          allergies: dbProfile?.allergies || userProfile?.allergies || [],
          medications: dbProfile?.medications || userProfile?.medications || [],
          conditions: dbProfile?.conditions || userProfile?.conditions || [],
        };
      }
    } catch (authError) {
      console.warn('Backend authentication skipped:', authError);
    }

    const { rawBase64, resolvedMimeType } = parseBase64DataUri(file, mimeType || 'application/pdf');
    const profileContext = buildProfileContext(userProfile, 'User Profile Context');

    const prompt = `Analyze this medical lab report image/document. Extract all clinical biomarkers/metrics, their categories, values, units, reference ranges, and statuses (Normal, Borderline, High, Low).

Then, evaluate potential conflicts specifically against this user profile:
${profileContext}

CRITICAL EVALUATION RULES:
1. If the user's allergies include any compounds or components flagged in the report as problematic or if the report recommends treatments/medications that conflict with their allergies, identify it.
2. If the user has existing conditions (e.g. Hypertension, Diabetes) and the report shows metrics that indicate high risk or severe abnormalities related to those conditions, flag a conflict/warning.
3. If the user's active medications have known interactions with any recommendations or findings in this report, flag it.

Your response MUST be valid JSON matching the following schema. Return only the raw JSON, no markdown code block wraps.

JSON Schema:
{
  "name": "Name of the Report (e.g., Comprehensive Metabolic Panel)",
  "type": "Report Type (e.g., Blood Test, Cardiac Indicators, Urinalysis)",
  "metrics": [
    {
      "name": "Biomarker Name (e.g., Fasting Glucose)",
      "category": "Category (e.g., Glycemic Control)",
      "value": "Value (e.g., 104)",
      "unit": "Unit (e.g., mg/dL)",
      "referenceRange": "Reference Range (e.g., 70 - 99)",
      "status": "Status (Normal, Borderline, High, Low)"
    }
  ],
  "explanation": "A detailed clinical diagnostic explanation from the AI agents based on the user's profile and conditions.",
  "recs": [
    "list of actionable recommendation items tailored to the user's conditions, allergies, and medications"
  ]
}`;

    const parsed = await callGeminiJson<Record<string, unknown>>(geminiKey, {
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType: resolvedMimeType, data: rawBase64 } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            type: { type: 'STRING' },
            metrics: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  category: { type: 'STRING' },
                  value: { type: 'STRING' },
                  unit: { type: 'STRING' },
                  referenceRange: { type: 'STRING' },
                  status: { type: 'STRING' },
                },
                required: ['name', 'category', 'value', 'unit', 'referenceRange', 'status'],
              },
            },
            explanation: { type: 'STRING' },
            recs: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['name', 'type', 'metrics', 'explanation', 'recs'],
        },
      },
    });

    parsed.fileName = fileName;
    return NextResponse.json(parsed);
  } catch (error: unknown) {
    console.error('Error in analyze-report API route:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Report analysis failed: ${message}` },
      { status: 502 }
    );
  }
}
