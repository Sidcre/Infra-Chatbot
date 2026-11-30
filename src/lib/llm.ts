/**
 * LLM provider: OpenRouter (https://openrouter.ai) — one API key,
 * hundreds of models incl. free ones. Set in .env / Vercel env vars:
 *   OPENROUTER_API_KEY=sk-or-v1-...
 *   OPENROUTER_MODEL=meta-lllama/llama-3.3-70b-instruct:free   (optional)
 *
 * The chat route degrades gracefully to a retrieval-only answer if the
 * provider is unreachable, so the app never hard-fails.
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const DEFAULT_MODEL =
  process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';

export function llmConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

export async function chatCompletion(
  messages: ChatMessage[],
  temperature = 0.2
): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    throw new Error(
      'No LLM provider configured — set OPENROUTER_API_KEY (free key: https://openrouter.ai/keys)'
    );
  }
  const res = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      // OpenRouter attribution headers (optional, good etiquette)
      'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
      'X-Title': 'Infra Runbook Assistant',
    },
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      messages,
      temperature,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(
      `OpenRouter request failed (${res.status}): ${body.slice(0, 160) || res.statusText}`
    );
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('OpenRouter returned an empty completion');
  return String(content).trim();
}
