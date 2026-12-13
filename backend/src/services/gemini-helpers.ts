export interface ApiUserProfile {
  name?: string;
  email?: string;
  age?: number | string;
  bloodGroup?: string;
  blood_group?: string;
  conditions?: string[] | string;
  allergies?: string[] | string;
  medications?: string[] | string;
}

function formatListField(val?: string[] | string): string {
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : 'None';
  return val || 'None';
}

/**
 * Formats a patient health profile into a consistent prompt context block.
 */
export function buildProfileContext(
  userProfile?: ApiUserProfile | null,
  header = 'User Health Profile'
): string {
  if (!userProfile) return `${header}: (Not provided)`;

  const lines = [
    `${header}:`,
    `- Name: ${userProfile.name || 'User'}`,
    `- Age: ${userProfile.age || '32'}`,
    `- Blood Group: ${userProfile.bloodGroup || userProfile.blood_group || 'Unknown'}`,
    `- Existing Conditions: ${formatListField(userProfile.conditions)}`,
    `- Allergies: ${formatListField(userProfile.allergies)}`,
    `- Active Medications: ${formatListField(userProfile.medications)}`,
  ];

  return lines.join('\n');
}

/**
 * Extracts raw base64 payload and resolved MIME type from a data URI or raw base64 string.
 */
export function parseBase64DataUri(
  input: string,
  fallbackMimeType = 'image/jpeg'
): { rawBase64: string; resolvedMimeType: string } {
  const match = input.match(/^data:(.+);base64,(.+)$/);
  if (match) {
    return {
      resolvedMimeType: match[1],
      rawBase64: match[2],
    };
  }
  return {
    resolvedMimeType: fallbackMimeType,
    rawBase64: input,
  };
}

/**
 * Calls Gemini generateContent with ordered model fallback and extracts text output.
 */
export async function callGeminiJson<T = Record<string, unknown>>(
  apiKey: string,
  requestBody: Record<string, unknown>,
  models: string[] = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest']
): Promise<T> {
  let lastError: Error | null = null;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) {
        const errText = await res.text();
        lastError = new Error(`Gemini API error (${model}): ${res.status} - ${errText}`);
        console.warn(lastError.message);
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        lastError = new Error(`Empty response from Gemini (${model})`);
        continue;
      }

      return JSON.parse(text) as T;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn(`Failed calling Gemini model ${model}:`, lastError.message);
    }
  }

  throw lastError || new Error('All Gemini models failed');
}
