import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AI_CONFIG } from '@/lib/ai/config'
import type { AiProviderConfig } from '@/lib/ai/types'
import {
  resolveVoiceTranscriptionTarget,
  transcribeAudioWithAi,
} from '@/lib/ai/voiceTranscribe'

function makeConfig(overrides: Partial<AiProviderConfig> = {}): AiProviderConfig {
  return {
    ...DEFAULT_AI_CONFIG,
    enabled: true,
    apiKey: 'test-key',
    ...overrides,
  }
}

describe('resolveVoiceTranscriptionTarget', () => {
  it('returns null when AI is disabled or unconfigured', () => {
    expect(
      resolveVoiceTranscriptionTarget({ ...DEFAULT_AI_CONFIG, enabled: false }),
    ).toBeNull()
    expect(
      resolveVoiceTranscriptionTarget(makeConfig({ apiKey: '' })),
    ).toBeNull()
  })

  it('resolves Gemini multimodal target for Gemini provider', () => {
    const target = resolveVoiceTranscriptionTarget(
      makeConfig({
        presetId: 'gemini',
        providerId: 'gemini',
        model: 'gemini-4-hydrogen',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: 'AIza-test',
      }),
    )
    expect(target).toMatchObject({
      kind: 'gemini',
      presetId: 'gemini',
      model: 'gemini-4-hydrogen',
      label: 'Gemini Audio',
    })
  })

  it('resolves OpenAI with gpt-4o-mini-transcribe and whisper-1 fallback', () => {
    const target = resolveVoiceTranscriptionTarget(
      makeConfig({
        presetId: 'openai',
        providerId: 'openai-compat',
      }),
    )
    expect(target).toMatchObject({
      kind: 'openai-audio',
      presetId: 'openai',
      model: 'gpt-4o-mini-transcribe',
      fallbackModel: 'whisper-1',
    })
  })

  it('resolves Groq Whisper target and falls back to saved Groq key when chat uses Anthropic', () => {
    const groqTarget = resolveVoiceTranscriptionTarget(
      makeConfig({
        presetId: 'groq',
        providerId: 'openai-compat',
        baseUrl: 'https://api.groq.com/openai/v1',
      }),
    )
    expect(groqTarget?.model).toBe('whisper-large-v3-turbo')

    const anthropicWithSavedGroq = resolveVoiceTranscriptionTarget(
      makeConfig({
        presetId: 'anthropic',
        providerId: 'anthropic',
        baseUrl: 'https://api.anthropic.com/v1',
        model: 'claude-sonnet-5-5',
        apiKey: 'sk-ant-123',
        apiKeys: {
          anthropic: 'sk-ant-123',
          groq: 'gsk-saved-key',
        },
      }),
    )
    expect(anthropicWithSavedGroq).toMatchObject({
      kind: 'openai-audio',
      presetId: 'groq',
      apiKey: 'gsk-saved-key',
      model: 'whisper-large-v3-turbo',
    })
  })

  it('requires explicit transcriptionModel for custom OpenAI-compatible endpoints', () => {
    const withoutOverride = resolveVoiceTranscriptionTarget(
      makeConfig({
        presetId: 'custom',
        providerId: 'openai-compat',
        baseUrl: 'https://my-proxy.example/v1',
        apiKey: 'k',
      }),
    )
    expect(withoutOverride).toBeNull()

    const withOverride = resolveVoiceTranscriptionTarget(
      makeConfig({
        presetId: 'custom',
        providerId: 'openai-compat',
        baseUrl: 'https://my-proxy.example/v1',
        apiKey: 'k',
        transcriptionModel: 'faster-whisper-large-v3',
      }),
    )
    expect(withOverride).toMatchObject({
      kind: 'openai-audio',
      model: 'faster-whisper-large-v3',
    })
  })
})

describe('transcribeAudioWithAi', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('posts base64 inlineData to Gemini generateContent with language and context hint', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Oxidative phosphorylation' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], {
      type: 'audio/webm;codecs=opus',
    })

    const text = await transcribeAudioWithAi({
      audioBlob: blob,
      config: makeConfig({
        presetId: 'gemini',
        providerId: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        model: 'gemini-4-hydrogen',
        apiKey: 'AIza-secret',
      }),
      language: 'en',
      contextHint: 'What produces ATP in mitochondria?',
    })

    expect(text).toBe('Oxidative phosphorylation')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]!
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
    )
    const headers = (init?.headers ?? {}) as Record<string, string>
    expect(headers['x-goog-api-key']).toBe('AIza-secret')
    const body = JSON.parse(String(init?.body))
    expect(body.contents[0].parts[0].text).toContain('Primary spoken language: English')
    expect(body.contents[0].parts[0].text).toContain('What produces ATP in mitochondria?')
    expect(body.contents[0].parts[1].inlineData).toMatchObject({
      mimeType: 'audio/webm',
      data: 'AQIDBA==',
    })
  })

  it('posts multipart FormData to OpenAI audio/transcriptions and falls back to whisper-1 on 404', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'Model not found' } }), {
          status: 404,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ text: 'Mitochondria' }), { status: 200 }),
      )

    const blob = new Blob([new Uint8Array([5, 6, 7])], { type: 'audio/webm' })

    const text = await transcribeAudioWithAi({
      audioBlob: blob,
      config: makeConfig({
        presetId: 'openai',
        providerId: 'openai-compat',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'sk-openai-test',
      }),
      language: 'pl',
    })

    expect(text).toBe('Mitochondria')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      'https://api.openai.com/v1/audio/transcriptions',
    )
    const firstForm = fetchSpy.mock.calls[0]?.[1]?.body as FormData
    const secondForm = fetchSpy.mock.calls[1]?.[1]?.body as FormData
    expect(firstForm.get('model')).toBe('gpt-4o-mini-transcribe')
    expect(firstForm.get('language')).toBe('pl')
    expect(secondForm.get('model')).toBe('whisper-1')
  })
})
