import { describe, expect, it, vi } from 'vitest';
import {
  createGeminiProvider,
  DEFAULT_GEMINI_MODEL,
} from '../src/features/chat/gemini-adapter';

describe('Gemini LLM adapter (mocked fetchImpl)', () => {
  it('isConfigured returns false when no API key is provided and true when configured', async () => {
    const emptyProvider = createGeminiProvider({ apiKey: '' });
    const whitespaceProvider = createGeminiProvider({ apiKey: '   ' });
    const configuredProvider = createGeminiProvider({ apiKey: 'AIza-test-key-123' });

    expect(emptyProvider.isConfigured()).toBe(false);
    expect(whitespaceProvider.isConfigured()).toBe(false);
    expect(configuredProvider.isConfigured()).toBe(true);

    await expect(
      emptyProvider.generateReply({
        system: 'System prompt',
        messages: [{ role: 'user', content: 'Hola' }],
      }),
    ).rejects.toThrow(/not configured/i);
  });

  it('POSTs to the Gemini generateContent endpoint with API key ONLY in x-goog-api-key header', async () => {
    const apiKey = 'AIza-secret-header-only-key';
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Hola desde Gemini.' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const provider = createGeminiProvider({
      apiKey,
      model: 'gemini-2.5-flash-lite',
      fetchImpl: fetchMock,
    });

    await provider.generateReply({
      system: 'Sos asistente de NÓMADE.',
      messages: [{ role: 'user', content: 'Qué recomendás?' }],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    const urlStr = String(calledUrl);
    expect(urlStr).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent',
    );
    expect(urlStr).not.toContain(apiKey);
    expect(new URL(urlStr).search).toBe('');

    expect(calledInit?.method).toBe('POST');
    const headers = calledInit?.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe(apiKey);
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('maps assistant role to model, sends systemInstruction + generationConfig, and trims multi-part text', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: '  Te recomiendo la Remera Básica Blanca ' },
                  { text: 'y la Gorra Minimal Negra.\n  ' },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const provider = createGeminiProvider({
      apiKey: 'AIza-valid-key',
      model: DEFAULT_GEMINI_MODEL,
      fetchImpl: fetchMock,
    });

    const reply = await provider.generateReply({
      system: 'Políticas oficiales y catálogo real.',
      messages: [
        { role: 'user', content: 'Hola!' },
        { role: 'assistant', content: '¡Hola! ¿En qué te ayudo?' },
        { role: 'user', content: 'Busco un regalo.' },
      ],
    });

    expect(reply).toBe(
      'Te recomiendo la Remera Básica Blanca y la Gorra Minimal Negra.',
    );

    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(String(calledUrl)).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
    );

    const parsedBody = JSON.parse(String(calledInit?.body)) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
      generationConfig: { temperature: number; maxOutputTokens: number };
    };

    expect(parsedBody.systemInstruction).toEqual({
      parts: [{ text: 'Políticas oficiales y catálogo real.' }],
    });
    expect(parsedBody.contents).toEqual([
      { role: 'user', parts: [{ text: 'Hola!' }] },
      { role: 'model', parts: [{ text: '¡Hola! ¿En qué te ayudo?' }] },
      { role: 'user', parts: [{ text: 'Busco un regalo.' }] },
    ]);
    expect(parsedBody.generationConfig).toEqual({
      temperature: 0.3,
      maxOutputTokens: 350,
    });
  });

  it('throws a sanitized error without leaking API key or raw body on HTTP 403/500 responses', async () => {
    const secretKey = 'AIza-DO-NOT-LEAK-987654321';

    for (const status of [403, 500] as const) {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: status,
              message: `API key ${secretKey} rejected for project internal-prod-01`,
            },
          }),
          { status, headers: { 'Content-Type': 'application/json' } },
        ),
      );

      const provider = createGeminiProvider({
        apiKey: secretKey,
        fetchImpl: fetchMock,
      });

      let caught: unknown;
      try {
        await provider.generateReply({
          system: 'System',
          messages: [{ role: 'user', content: 'Hola' }],
        });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(Error);
      const message = (caught as Error).message;
      expect(message).toContain(String(status));
      expect(message).not.toContain(secretKey);
      expect(message).not.toContain('internal-prod-01');
    }
  });
});
