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

    const prompt = `Analyze this food image. Identify the primary food item(s) present, estimate the calories (in kcal), protein (in grams), carbs (in grams), and fat (in grams). Also calculate a health score out of 100 representing its overall nutritional value.

Then, evaluate potential conflicts specifically against this user profile:
${profileContext}

CRITICAL EVALUATION RULES:
1. If the food contains ingredients matching any of the user's allergies (e.g. peanuts, dairy, wheat/gluten, shellfish), flag a conflict item starting with "ALLERGY ALERT: ".
2. If the user has Hypertension and the food contains high sodium/saturated fats, flag a conflict.
3. If the user has Diabetes and the food is high in simple sugars or high glycemic carbs, flag a conflict.
4. If there are any potential food-drug interactions with the user's active medications, flag a conflict.

Your response MUST be valid JSON matching the following schema. Return only the raw JSON, no markdown code block wraps.

JSON Schema:
{
  "foodName": "Identified Food Name (e.g. Grilled Salmon Salad with Quinoa)",
  "calories": 450,
  "protein": 35,
  "carbs": 25,
  "fat": 18,
  "healthScore": 88,
  "conflicts": [
    "Description of conflict (e.g., 'ALLERGY ALERT: Detected cheese which matches your dairy allergy')"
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
            foodName: { type: 'STRING' },
            calories: { type: 'INTEGER' },
            protein: { type: 'INTEGER' },
            carbs: { type: 'INTEGER' },
            fat: { type: 'INTEGER' },
            healthScore: { type: 'INTEGER' },
            conflicts: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['foodName', 'calories', 'protein', 'carbs', 'fat', 'healthScore', 'conflicts'],
        },
      },
    });

    return NextResponse.json(parsed);
  } catch (error: unknown) {
    console.error('Error in scan-food API route:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Food scan failed: ${message}` },
      { status: 502 }
    );
  }
}
