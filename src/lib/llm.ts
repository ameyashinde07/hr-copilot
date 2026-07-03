import OpenAI from 'openai';

/**
 * Groq exposes an OpenAI-compatible API, so the standard SDK works with a
 * custom base URL. Centralised here so swapping providers (or adding a
 * fallback) touches one file.
 */
let client: OpenAI | null = null;

export function llm(): OpenAI {
  if (!client) {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      throw new Error('GROQ_API_KEY is not set');
    }
    client = new OpenAI({
      apiKey,
      baseURL: 'https://api.groq.com/openai/v1',
    });
  }
  return client;
}

export const CHAT_MODEL = process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile';

export interface RecoveredToolCall {
  id: string;
  name: string;
  arguments: string;
}

/**
 * Llama models on Groq occasionally emit their internal
 * `<function=name {json}</function>` syntax instead of a structured tool
 * call; Groq then rejects the generation with code `tool_use_failed` but
 * includes the raw text. Parse the intended calls out of it so one model
 * hiccup doesn't fail the whole request.
 */
export function parseFailedToolCalls(error: unknown): RecoveredToolCall[] | null {
  const payload = (error as { error?: { code?: string; failed_generation?: string } })?.error;
  if (payload?.code !== 'tool_use_failed' || !payload.failed_generation) return null;

  const calls: RecoveredToolCall[] = [];
  const pattern = /<function=(\w+)\s*(\{[\s\S]*?\})?\s*(?:<\/function>)?/g;
  for (const match of payload.failed_generation.matchAll(pattern)) {
    const args = match[2] ?? '{}';
    try {
      JSON.parse(args);
    } catch {
      continue;
    }
    calls.push({
      id: `recovered_${calls.length}_${Date.now()}`,
      name: match[1],
      arguments: args,
    });
  }
  return calls.length > 0 ? calls : null;
}
