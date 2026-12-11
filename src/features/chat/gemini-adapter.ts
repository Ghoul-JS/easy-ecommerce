import { z } from 'zod';
import { env } from '../../env';
import type { ChatLLMGenerateInput, ChatLLMProvider } from './ports';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_TIMEOUT_MS = 12_000;
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiProviderOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const geminiResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(
                z.object({
                  text: z.string().optional(),
                }),
              )
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
});

function resolveApiKey(explicit?: string): string | undefined {
  if (explicit !== undefined) {
    const trimmed = explicit.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  const fromEnv =
    process.env.GEMINI_API_KEY ??
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ??
    env.GEMINI_API_KEY;
  const trimmed = fromEnv?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function resolveModel(explicit?: string, override?: string): string {
  const candidate =
    override?.trim() ||
    explicit?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    env.GEMINI_MODEL ||
    DEFAULT_GEMINI_MODEL;
  return candidate;
}

/**
 * Adaptador HTTP directo a Google Gemini API (tier gratuito en AI Studio, sin SDK extra).
 * Usa `fetch` nativo de Node 22 con `fetchImpl` inyectable para tests deterministas y
 * envía la clave únicamente por header `x-goog-api-key` (nunca en query string ni logs).
 */
export function createGeminiProvider(
  options: GeminiProviderOptions = {},
): ChatLLMProvider {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    isConfigured(): boolean {
      return Boolean(resolveApiKey(options.apiKey));
    },

    async generateReply(input: ChatLLMGenerateInput): Promise<string> {
      const apiKey = resolveApiKey(options.apiKey);
      if (!apiKey) {
        throw new Error('Gemini API key is not configured');
      }

      const model = resolveModel(options.model, input.model);
      const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

      const contents = input.messages.map((msg) => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      }));

      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: input.system }],
          },
          contents,
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 350,
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`Gemini request failed with status ${response.status}`);
      }

      let raw: unknown;
      try {
        raw = await response.json();
      } catch {
        throw new Error('Gemini returned malformed JSON');
      }

      const parsed = geminiResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error('Gemini returned an unexpected response payload');
      }

      const parts = parsed.data.candidates?.[0]?.content?.parts ?? [];
      const text = parts
        .map((part) => part.text ?? '')
        .join('')
        .trim();

      if (!text) {
        throw new Error('Gemini returned an empty response');
      }

      return text;
    },
  };
}
