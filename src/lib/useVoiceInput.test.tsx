// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AI_CONFIG } from '@/lib/ai/config'
import type { AiProviderConfig } from '@/lib/ai/types'
import { useVoiceInput, type UseVoiceInputReturn } from '@/lib/useVoiceInput'
import type { SupportedLocale } from '@/lib/settingsStore'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Harness({
  language,
  aiConfig,
  contextHint,
  onFinalTranscript,
  onResult,
}: {
  language?: SupportedLocale
  aiConfig?: AiProviderConfig
  contextHint?: string
  onFinalTranscript: (t: string) => void
  onResult: (r: UseVoiceInputReturn) => void
}) {
  const voice = useVoiceInput({
    language,
    aiConfig,
    contextHint,
    onFinalTranscript,
  })
  useEffect(() => {
    onResult(voice)
  }, [voice, onResult])
  return null
}

describe('useVoiceInput', () => {
  const originalSpeech = (window as unknown as { SpeechRecognition?: unknown })
    .SpeechRecognition
  const originalWebkit = (
    window as unknown as { webkitSpeechRecognition?: unknown }
  ).webkitSpeechRecognition
  let container: HTMLDivElement

  beforeEach(() => {
    delete (window as unknown as { SpeechRecognition?: unknown })
      .SpeechRecognition
    delete (window as unknown as { webkitSpeechRecognition?: unknown })
      .webkitSpeechRecognition
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    if (originalSpeech) {
      (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
        originalSpeech
    }
    if (originalWebkit) {
      (
        window as unknown as { webkitSpeechRecognition?: unknown }
      ).webkitSpeechRecognition = originalWebkit
    }
    container.remove()
  })

  it('reports unsupported cleanly when SpeechRecognition is unavailable', () => {
    const onFinal = vi.fn()
    let latest!: UseVoiceInputReturn
    const root = createRoot(container)
    act(() => {
      root.render(
        <Harness
          language="en"
          onFinalTranscript={onFinal}
          onResult={(r) => {
            latest = r
          }}
        />,
      )
    })

    expect(latest.isSupported).toBe(false)
    expect(latest.isListening).toBe(false)
    act(() => {
      latest.start()
    })
    expect(latest.error).toContain('not supported')

    act(() => {
      root.unmount()
    })
  })

  it('streams interim and final transcripts and cleans up on unmount', () => {
    const instances: Array<{
      lang: string
      continuous: boolean
      interimResults: boolean
      onresult: ((e: unknown) => void) | null
      onerror: ((e: unknown) => void) | null
      onend: (() => void) | null
      start: ReturnType<typeof vi.fn>
      stop: ReturnType<typeof vi.fn>
      abort: ReturnType<typeof vi.fn>
    }> = []

    class MockSpeechRecognition {
      lang = ''
      continuous = false
      interimResults = false
      onresult: ((e: unknown) => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      start = vi.fn()
      stop = vi.fn()
      abort = vi.fn()
      constructor() {
        instances.push(this)
      }
    }

    ;(
      window as unknown as { webkitSpeechRecognition?: unknown }
    ).webkitSpeechRecognition = MockSpeechRecognition

    const onFinal = vi.fn()
    let latest!: UseVoiceInputReturn
    const root = createRoot(container)
    act(() => {
      root.render(
        <Harness
          language="pl"
          onFinalTranscript={onFinal}
          onResult={(r) => {
            latest = r
          }}
        />,
      )
    })

    expect(latest.isSupported).toBe(true)

    act(() => {
      latest.start()
    })

    expect(instances).toHaveLength(1)
    expect(instances[0].lang).toBe('pl-PL')
    expect(instances[0].continuous).toBe(true)
    expect(instances[0].interimResults).toBe(true)
    expect(latest.isListening).toBe(true)

    act(() => {
      instances[0].onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: false, 0: { transcript: 'mitochon' } },
        },
      })
    })
    expect(latest.interimTranscript).toBe('mitochon')
    expect(onFinal).not.toHaveBeenCalled()

    act(() => {
      instances[0].onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: 'mitochondria' } },
        },
      })
    })
    expect(onFinal).toHaveBeenCalledWith('mitochondria')

    act(() => {
      root.unmount()
    })
    expect(instances[0].abort).toHaveBeenCalled()
  })

  it('records via MediaRecorder and transcribes with AI when configured, and discards on cancel()', async () => {
    const origMediaRecorder = window.MediaRecorder
    const origMediaDevices = navigator.mediaDevices

    const trackStop = vi.fn()
    const recorders: Array<{
      state: 'inactive' | 'recording'
      mimeType: string
      ondataavailable: ((e: { data: Blob }) => void) | null
      onstop: (() => void) | null
      onerror: (() => void) | null
      start: () => void
      stop: () => void
    }> = []

    class MockMediaRecorder {
      static isTypeSupported = () => true
      state: 'inactive' | 'recording' = 'inactive'
      mimeType = 'audio/webm'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor() {
        recorders.push(this)
      }
      start = () => {
        this.state = 'recording'
      }
      stop = () => {
        this.state = 'inactive'
        this.ondataavailable?.({
          data: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }),
        })
        this.onstop?.()
      }
    }

    Object.defineProperty(window, 'MediaRecorder', {
      configurable: true,
      value: MockMediaRecorder,
    })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: trackStop }],
        })),
      },
    })

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ text: 'Krebs cycle' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    try {
      const onFinal = vi.fn()
      let latest!: UseVoiceInputReturn
      const aiConfig: AiProviderConfig = {
        ...DEFAULT_AI_CONFIG,
        enabled: true,
        presetId: 'groq',
        providerId: 'openai-compat',
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: 'gsk-test',
        voiceEngine: 'auto',
      }

      const root = createRoot(container)
      act(() => {
        root.render(
          <Harness
            language="en"
            aiConfig={aiConfig}
            contextHint="Citric acid cycle"
            onFinalTranscript={onFinal}
            onResult={(r) => {
              latest = r
            }}
          />,
        )
      })

      expect(latest.isSupported).toBe(true)
      expect(latest.activeEngine).toBe('ai')
      expect(latest.engineLabel).toBe('Groq Whisper')

      await act(async () => {
        latest.start()
        await Promise.resolve()
      })
      expect(latest.isListening).toBe(true)

      await act(async () => {
        latest.stop()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(trackStop).toHaveBeenCalled()
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      expect(onFinal).toHaveBeenCalledWith('Krebs cycle')

      // Recording followed by cancel() must not trigger transcription
      onFinal.mockClear()
      fetchSpy.mockClear()
      await act(async () => {
        latest.start()
        await Promise.resolve()
      })
      await act(async () => {
        latest.cancel()
        await Promise.resolve()
      })
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(onFinal).not.toHaveBeenCalled()

      act(() => {
        root.unmount()
      })
    } finally {
      Object.defineProperty(window, 'MediaRecorder', {
        configurable: true,
        value: origMediaRecorder,
      })
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: origMediaDevices,
      })
      vi.restoreAllMocks()
    }
  })
})
