import { getSavedApiKey, isAiConfigured } from '@/lib/ai/config'
import { createHttpAiError, normalizeBaseUrl } from '@/lib/ai/errors'
import { getAiProviderPreset } from '@/lib/ai/presets'
import type { AiProviderConfig, AiProviderPresetId } from '@/lib/ai/types'
import type { SupportedLocale } from '@/lib/settingsStore'

export interface VoiceTranscriptionTarget {
  kind: 'gemini' | 'openai-audio'
  presetId: AiProviderPresetId
  baseUrl: string
  apiKey: string
  model: string
  fallbackModel?: string
  label: string
}

const LANGUAGE_NAMES: Record<SupportedLocale, string> = {
  en: 'English',
  pl: 'Polish',
  de: 'German',
  es: 'Spanish',
  fr: 'French',
}

/**
 * Resolves the best available AI audio transcription endpoint from the user's AI config.
 * Checks the active provider first, then falls back to any saved Groq / OpenAI / Gemini key.
 */
export function resolveVoiceTranscriptionTarget(
  config: AiProviderConfig,
): VoiceTranscriptionTarget | null {
  if (!config.enabled) return null

  const overrideModel = config.transcriptionModel?.trim() || ''

  if (isAiConfigured(config)) {
    if (config.providerId === 'gemini') {
      const model = (overrideModel || config.model).replace(/^models\//, '')
      return {
        kind: 'gemini',
        presetId: 'gemini',
        baseUrl: normalizeBaseUrl(
          config.baseUrl.trim() || getAiProviderPreset('gemini').defaultBaseUrl,
        ),
        apiKey: config.apiKey.trim(),
        model,
        label: 'Gemini Audio',
      }
    }

    if (config.presetId === 'openai') {
      return {
        kind: 'openai-audio',
        presetId: 'openai',
        baseUrl: normalizeBaseUrl(
          config.baseUrl.trim() || getAiProviderPreset('openai').defaultBaseUrl,
        ),
        apiKey: config.apiKey.trim(),
        model: overrideModel || 'gpt-4o-mini-transcribe',
        fallbackModel: overrideModel ? undefined : 'whisper-1',
        label: 'OpenAI Transcribe',
      }
    }

    if (config.presetId === 'groq') {
      return {
        kind: 'openai-audio',
        presetId: 'groq',
        baseUrl: normalizeBaseUrl(
          config.baseUrl.trim() || getAiProviderPreset('groq').defaultBaseUrl,
        ),
        apiKey: config.apiKey.trim(),
        model: overrideModel || 'whisper-large-v3-turbo',
        label: 'Groq Whisper',
      }
    }

    if (config.presetId === 'mistral') {
      return {
        kind: 'openai-audio',
        presetId: 'mistral',
        baseUrl: normalizeBaseUrl(
          config.baseUrl.trim() ||
            getAiProviderPreset('mistral').defaultBaseUrl,
        ),
        apiKey: config.apiKey.trim(),
        model: overrideModel || 'voxtral-mini-latest',
        label: 'Mistral Audio',
      }
    }

    if (
      (config.presetId === 'custom' ||
        config.presetId === 'lmstudio' ||
        config.presetId === 'ollama') &&
      overrideModel
    ) {
      return {
        kind: 'openai-audio',
        presetId: config.presetId,
        baseUrl: normalizeBaseUrl(config.baseUrl.trim()),
        apiKey: config.apiKey.trim(),
        model: overrideModel,
        label: 'Custom Whisper',
      }
    }
  }

  // Fallback to saved keys for audio-capable providers (e.g., when chat uses Anthropic/OpenRouter)
  const groqKey = getSavedApiKey(config, 'groq')
  if (groqKey) {
    return {
      kind: 'openai-audio',
      presetId: 'groq',
      baseUrl: normalizeBaseUrl(getAiProviderPreset('groq').defaultBaseUrl),
      apiKey: groqKey,
      model: 'whisper-large-v3-turbo',
      label: 'Groq Whisper',
    }
  }

  const openaiKey = getSavedApiKey(config, 'openai')
  if (openaiKey) {
    return {
      kind: 'openai-audio',
      presetId: 'openai',
      baseUrl: normalizeBaseUrl(getAiProviderPreset('openai').defaultBaseUrl),
      apiKey: openaiKey,
      model: 'gpt-4o-mini-transcribe',
      fallbackModel: 'whisper-1',
      label: 'OpenAI Transcribe',
    }
  }

  const geminiKey = getSavedApiKey(config, 'gemini')
  if (geminiKey) {
    const geminiPreset = getAiProviderPreset('gemini')
    return {
      kind: 'gemini',
      presetId: 'gemini',
      baseUrl: normalizeBaseUrl(geminiPreset.defaultBaseUrl),
      apiKey: geminiKey,
      model: geminiPreset.defaultModel,
      label: 'Gemini Audio',
    }
  }

  return null
}

export function isAiVoiceTranscriptionSupported(
  config: AiProviderConfig,
): boolean {
  return resolveVoiceTranscriptionTarget(config) !== null
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

function stripMimeParameters(rawMime: string): string {
  const clean = rawMime.split(';')[0]?.trim().toLowerCase()
  return clean || 'audio/webm'
}

function pickAudioFilename(mimeType: string): string {
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) {
    return 'recording.m4a'
  }
  if (mimeType.includes('ogg')) {
    return 'recording.ogg'
  }
  if (mimeType.includes('wav')) {
    return 'recording.wav'
  }
  return 'recording.webm'
}

async function transcribeWithGemini(
  target: VoiceTranscriptionTarget,
  audioBlob: Blob,
  language: SupportedLocale | 'auto',
  contextHint: string,
  signal?: AbortSignal,
): Promise<string> {
  const buffer = await audioBlob.arrayBuffer()
  const base64 = arrayBufferToBase64(buffer)
  const mimeType = stripMimeParameters(audioBlob.type)

  const promptLines = [
    "Transcribe the user's spoken audio verbatim.",
    'Output ONLY the exact transcript text with proper punctuation and capitalization—no commentary, quotes, timestamps, or prefixes.',
    'If no intelligible speech is present, return an empty string.',
  ]
  if (language !== 'auto') {
    promptLines.push(
      `Primary spoken language: ${LANGUAGE_NAMES[language] ?? language}.`,
    )
  }
  const cleanHint = contextHint.trim().slice(0, 220)
  if (cleanHint) {
    promptLines.push(
      `Context topic/terms for spelling accuracy only: ${cleanHint}`,
    )
  }

  const url = `${target.baseUrl}/models/${encodeURIComponent(target.model)}:generateContent`
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': target.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: promptLines.join('\n') },
            { inlineData: { mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
      },
    }),
  })

  if (!response.ok) {
    throw await createHttpAiError(response, 'Gemini')
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>
      }
    }>
  }

  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('')
    .trim()
  return text
}

async function postOpenAiTranscription(
  target: VoiceTranscriptionTarget,
  model: string,
  audioBlob: Blob,
  language: SupportedLocale | 'auto',
  contextHint: string,
  signal?: AbortSignal,
): Promise<Response> {
  const mimeType = stripMimeParameters(audioBlob.type)
  const filename = pickAudioFilename(mimeType)
  const form = new FormData()
  const fileOrBlob =
    typeof File !== 'undefined'
      ? new File([audioBlob], filename, { type: mimeType })
      : audioBlob
  form.append('file', fileOrBlob, filename)
  form.append('model', model)
  if (language !== 'auto') {
    form.append('language', language)
  }
  const cleanHint = contextHint.trim().slice(0, 220)
  if (cleanHint) {
    form.append('prompt', cleanHint)
  }

  const headers: Record<string, string> = {}
  if (target.apiKey) {
    headers.Authorization = `Bearer ${target.apiKey}`
  }

  const base = target.baseUrl.replace(/\/chat\/completions$/i, '')
  const url = `${base}/audio/transcriptions`
  return fetch(url, {
    method: 'POST',
    signal,
    headers,
    body: form,
  })
}

async function transcribeWithOpenAiAudio(
  target: VoiceTranscriptionTarget,
  audioBlob: Blob,
  language: SupportedLocale | 'auto',
  contextHint: string,
  signal?: AbortSignal,
): Promise<string> {
  let response = await postOpenAiTranscription(
    target,
    target.model,
    audioBlob,
    language,
    contextHint,
    signal,
  )

  if (
    !response.ok &&
    (response.status === 400 || response.status === 404) &&
    target.fallbackModel
  ) {
    response = await postOpenAiTranscription(
      target,
      target.fallbackModel,
      audioBlob,
      language,
      contextHint,
      signal,
    )
  }

  if (!response.ok) {
    throw await createHttpAiError(response, target.label)
  }

  const rawText = await response.text()
  try {
    const parsed = JSON.parse(rawText) as { text?: string }
    return (parsed.text ?? '').trim()
  } catch {
    return rawText.trim()
  }
}

export async function transcribeAudioWithAi({
  audioBlob,
  config,
  language = 'auto',
  contextHint = '',
  signal,
}: {
  audioBlob: Blob
  config: AiProviderConfig
  language?: SupportedLocale | 'auto'
  contextHint?: string
  signal?: AbortSignal
}): Promise<string> {
  const target = resolveVoiceTranscriptionTarget(config)
  if (!target) {
    throw new Error(
      'AI audio transcription is not available for the active provider. Save an OpenAI, Groq, or Gemini API key in AI Settings, or switch Voice Engine to Browser Speech.',
    )
  }

  if (target.kind === 'gemini') {
    return transcribeWithGemini(
      target,
      audioBlob,
      language,
      contextHint,
      signal,
    )
  }

  return transcribeWithOpenAiAudio(
    target,
    audioBlob,
    language,
    contextHint,
    signal,
  )
}
