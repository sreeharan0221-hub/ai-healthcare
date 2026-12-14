import { NextResponse } from 'next/server';
import { callGeminiJson } from '@/backend/services/gemini-helpers';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      targetLanguage?: string;
      items?: Array<{ id: string; text: string }>;
    };

    const targetLanguage = String(body.targetLanguage || 'English').trim();
    const items = Array.isArray(body.items) ? body.items.slice(0, 12) : [];

    if (items.length === 0) {
      return NextResponse.json({ translations: {} });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured' },
        { status: 500 }
      );
    }

    const parsed = await callGeminiJson<{
      translations?: Array<{ id: string; text: string }>;
    }>(geminiKey, {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Translate each medical assistant message accurately and naturally into ${targetLanguage} (using natural native script for ${targetLanguage}, keeping medication and patient names clear). Preserve markdown formatting and numbers.

Input items:
${JSON.stringify(items)}

Return valid JSON matching {"translations": [{"id": "...", "text": "..."}]} keeping every item's exact "id".`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            translations: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  id: { type: 'STRING' },
                  text: { type: 'STRING' },
                },
                required: ['id', 'text'],
              },
            },
          },
          required: ['translations'],
        },
      },
    });

    const map: Record<string, string> = {};
    for (const entry of parsed.translations || []) {
      if (entry.id && typeof entry.text === 'string' && entry.text.trim()) {
        map[entry.id] = entry.text.trim();
      }
    }

    return NextResponse.json({ translations: map });
  } catch (error: unknown) {
    console.warn('Batch translation error:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
