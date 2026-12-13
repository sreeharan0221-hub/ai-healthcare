import { NextResponse } from 'next/server';
import { callGeminiJson } from '@/backend/services/gemini-helpers';

/**
 * Transcribes uploaded audio via Gemini multimodal audio input, with optional Groq Whisper fallback.
 */
async function transcribeWithGemini(
  geminiKey: string,
  audioBase64: string,
  mimeType: string,
  language?: string | null
): Promise<string> {
  const langHint = language
    ? `Expected spoken language ISO code: "${language.split('-')[0]}".`
    : 'Detect the spoken language automatically.';

  const parsed = await callGeminiJson<{ text?: string }>(geminiKey, {
    contents: [
      {
        parts: [
          {
            text: `Transcribe the exact spoken words from this audio clip. ${langHint}
If the audio is silent, contains only background noise, or has no clear human speech, return {"text": ""}.
Return valid JSON with a single "text" string field containing only the transcript.`,
          },
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
        },
        required: ['text'],
      },
    },
  });

  return typeof parsed.text === 'string' ? parsed.text.trim() : '';
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const language = (formData.get('language') as string | null) || null;

    if (!file) {
      return NextResponse.json(
        { error: 'No audio file provided' },
        { status: 400 }
      );
    }

    if (file.size < 200) {
      return NextResponse.json({ text: '' });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;

    if (!geminiKey && !groqKey) {
      return NextResponse.json(
        { error: 'No speech-to-text API key (GEMINI_API_KEY) is configured in backend/.env' },
        { status: 500 }
      );
    }

    let lastError: Error | null = null;

    if (geminiKey) {
      try {
        const buffer = Buffer.from(await file.arrayBuffer());
        const base64Audio = buffer.toString('base64');
        const cleanMime = (file.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
        const text = await transcribeWithGemini(geminiKey, base64Audio, cleanMime, language);
        return NextResponse.json({ text, provider: 'gemini' });
      } catch (err: unknown) {
        lastError = err instanceof Error ? err : new Error(String(err));
        console.warn('Gemini STT failed:', lastError.message);
      }
    }

    if (groqKey) {
      const groqFormData = new FormData();
      groqFormData.append('file', file);
      groqFormData.append('model', 'whisper-large-v3-turbo');

      if (language) {
        groqFormData.append('language', language.split('-')[0]);
      }

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
        },
        body: groqFormData,
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Groq Whisper API error: ${errText}`);
      }

      const data = (await res.json()) as { text?: string };
      return NextResponse.json({ text: data.text || '', provider: 'groq' });
    }

    throw lastError || new Error('Audio transcription failed');
  } catch (error: unknown) {
    console.warn('Error in STT route:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: message || 'Transcription failed' },
      { status: 500 }
    );
  }
}
