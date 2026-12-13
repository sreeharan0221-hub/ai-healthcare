import { NextResponse } from 'next/server';
import {
  ApiUserProfile,
  buildProfileContext,
  callGeminiJson,
  parseBase64DataUri,
} from '@/backend/services/gemini-helpers';

export async function POST(req: Request) {
  let userProfile: ApiUserProfile | null = null;
  try {
    const body = (await req.json().catch(() => ({}))) as {
      image?: string;
      mimeType?: string;
      userProfile?: ApiUserProfile;
    };
    const image = body.image;
    const mimeType = body.mimeType;
    userProfile = body.userProfile || null;

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured in .env.local' },
        { status: 500 }
      );
    }

    if (!image) {
      return NextResponse.json(
        { error: 'No image data provided' },
        { status: 400 }
      );
    }

    const { rawBase64, resolvedMimeType } = parseBase64DataUri(image, mimeType || 'image/jpeg');
    const profileContext = buildProfileContext(userProfile);

    const prompt = `Analyze this medicine package image. Identify the medicine name, strength, generic/active ingredients, manufacturer, form (e.g. tablet, capsule, liquid), purpose, typical dosage, side effects, and generic drug interactions.

Then, evaluate potential conflicts specifically against this user profile:
${profileContext}

CRITICAL EVALUATION RULES:
1. If the user's allergies include the active ingredient or related compounds of this medicine, flag a "High" severity conflict.
2. If the user takes any active medications that have moderate or severe drug-to-drug interactions with this medicine, flag a "High" or "Medium" severity conflict.
3. If the user has any existing conditions that are contraindicated for this medicine (e.g. taking decongestants with high blood pressure), flag a conflict.

Your response MUST be valid JSON matching the following schema. Return only the raw JSON, no markdown code block wraps.

JSON Schema:
{
  "name": "Medicine Name & Strength (e.g. Tylenol Extra Strength 500mg)",
  "generic": "Active ingredient (e.g. Acetaminophen)",
  "category": "Drug class/category (e.g. Analgesic / Antipyretic)",
  "purpose": "Brief description of what this medicine is used for",
  "dosage": "Typical standard dosage instructions (e.g. 1 tablet every 4-6 hours as needed)",
  "sideEffects": ["list of common side effects"],
  "interactions": ["list of key general drug/food interactions"],
  "prescriptionRequired": false,
  "safetyScore": 85,
  "manufacturer": "Manufacturer name",
  "form": "Tablet / Capsule / Liquid / Cream",
  "profileConflicts": [
    {
      "severity": "High",
      "description": "Allergy warning: This medicine contains Penicillin which conflicts with your allergy."
    }
  ]
}`;

    const parsed = await callGeminiJson(geminiKey, {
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
            generic: { type: 'STRING' },
            category: { type: 'STRING' },
            purpose: { type: 'STRING' },
            dosage: { type: 'STRING' },
            sideEffects: { type: 'ARRAY', items: { type: 'STRING' } },
            interactions: { type: 'ARRAY', items: { type: 'STRING' } },
            prescriptionRequired: { type: 'BOOLEAN' },
            safetyScore: { type: 'INTEGER' },
            manufacturer: { type: 'STRING' },
            form: { type: 'STRING' },
            profileConflicts: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  severity: { type: 'STRING' },
                  description: { type: 'STRING' },
                },
                required: ['severity', 'description'],
              },
            },
          },
          required: [
            'name', 'generic', 'category', 'purpose', 'dosage',
            'sideEffects', 'interactions', 'prescriptionRequired',
            'safetyScore', 'manufacturer', 'form', 'profileConflicts',
          ],
        },
      },
    });

    return NextResponse.json(parsed);
  } catch (error: unknown) {
    console.error('Error in scan API route:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Medicine scan failed: ${message}` },
      { status: 502 }
    );
  }
}
