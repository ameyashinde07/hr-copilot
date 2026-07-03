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
