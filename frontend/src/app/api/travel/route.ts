import { NextResponse } from 'next/server';
import { ApiUserProfile, buildProfileContext, callGeminiJson } from '@/backend/services/gemini-helpers';

export async function POST(req: Request) {
  let destination = '';
  try {
    const body = (await req.json().catch(() => ({}))) as {
      destination?: string;
      userProfile?: ApiUserProfile;
    };
    destination = body.destination || '';

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured in .env.local' },
        { status: 500 }
      );
    }

    if (!destination) {
      return NextResponse.json(
        { error: 'Destination is required' },
        { status: 400 }
      );
    }

    const profileContext = buildProfileContext(body.userProfile, 'User Profile');

    const systemPrompt = `You are the HealthTwin Travel Health Copilot.
The user is planning a trip to a destination.
Analyze the local climate, typical air quality index warnings, recommended travel vaccinations (e.g., Yellow Fever, Typhoid, Hepatitis if applicable), general safety precautions, and key hospital references.

${profileContext}

CRITICAL RULES:
1. Custom-tailor the advice to the user's conditions (e.g. if they have asthma, warn them about cold weather/poor AQI; if they have hypertension, advise on long flights and heat).
2. Return your response as a valid JSON matching the following schema. Return only raw JSON, no markdown code block wraps.

JSON Schema:
{
  "destination": "Destination name",
  "climate": "Typical weather, climate, and temperature notes for the travel season",
  "aqiAdvice": "Air quality expectations and precautions, tailored to the patient profile",
  "vaccines": ["List of recommended vaccines or health shots"],
  "precautions": ["List of general health precautions (water safety, food caution, jetlag)"],
  "hospitals": [
    {
      "name": "Hospital Name",
      "address": "Hospital Address",
      "phone": "Emergency phone number"
    }
  ],
  "customTips": ["AI travel tips specific to the user's AI Health Guard profile"]
}`;

    const parsed = await callGeminiJson(geminiKey, {
      contents: [{ role: 'user', parts: [{ text: `Analyze travel health safety for: "${destination}"` }] }],
      systemInstruction: { parts: [{ text: systemPrompt }] },
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            destination: { type: 'STRING' },
            climate: { type: 'STRING' },
            aqiAdvice: { type: 'STRING' },
            vaccines: { type: 'ARRAY', items: { type: 'STRING' } },
            precautions: { type: 'ARRAY', items: { type: 'STRING' } },
            hospitals: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  address: { type: 'STRING' },
                  phone: { type: 'STRING' },
                },
                required: ['name', 'address', 'phone'],
              },
            },
            customTips: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['destination', 'climate', 'aqiAdvice', 'vaccines', 'precautions', 'hospitals', 'customTips'],
        },
      },
    });

    return NextResponse.json(parsed);
  } catch (error: unknown) {
    console.error('Error in travel API route:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Travel health analysis failed for "${destination}": ${message}` },
      { status: 502 }
    );
  }
}
