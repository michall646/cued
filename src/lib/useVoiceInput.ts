import { useCallback, useEffect, useRef, useState } from 'react'
import type { AiProviderConfig } from '@/lib/ai/types'
import {
  resolveVoiceTranscriptionTarget,
  transcribeAudioWithAi,
} from '@/lib/ai/voiceTranscribe'
import type { SupportedLocale } from '@/lib/settingsStore'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0?: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionResultListLike {
  length: number
  [index: number]: SpeechRecognitionResultLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: SpeechRecognitionResultListLike
}

interface SpeechRecognitionErrorEventLike {
  error: string
}

export interface SpeechRecognitionInstance {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionInstance

const LOCALE_TO_BCP47: Record<SupportedLocale, string> = {
  en: 'en-US',
  pl: 'pl-PL',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
}

const PREFERRED_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

function hasMediaRecorderSupport(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false
  }
  return (
    typeof window.MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  )
}

function pickSupportedAudioMime(): string | undefined {
  if (
    typeof window === 'undefined' ||
    typeof window.MediaRecorder?.isTypeSupported !== 'function'
  ) {
    return undefined
  }
  return PREFERRED_AUDIO_MIMES.find((mime) =>
    window.MediaRecorder.isTypeSupported(mime),
  )
}

function mapSpeechError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission denied'
    case 'no-speech':
      return 'No speech detected'
    case 'audio-capture':
      return 'No microphone found'
    case 'network':
      return 'Speech recognition network error'
    default:
      return 'Voice input stopped'
  }
}

function mapMediaError(err: unknown): string {
  if (err instanceof DOMException || (err && typeof err === 'object' && 'name' in err)) {
    const name = String((err as { name: string }).name)
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Microphone permission denied'
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone found'
    }
  }
  return err instanceof Error && err.message
    ? err.message
    : 'Could not start voice recording'
}

export interface UseVoiceInputOptions {
  language?: SupportedLocale
  aiConfig?: AiProviderConfig
  contextHint?: string
  onFinalTranscript: (transcript: string) => void
}

export interface UseVoiceInputReturn {
  isSupported: boolean
  isListening: boolean
  isTranscribing: boolean
  recordingSeconds: number
  activeEngine: 'ai' | 'browser'
  engineLabel: string
  interimTranscript: string
  error: string | null
  start: () => void
  stop: () => void
  cancel: () => void
  toggle: () => void
  clearError: () => void
}

export function useVoiceInput({
  language = 'en',
  aiConfig,
  contextHint = '',
  onFinalTranscript,
}: UseVoiceInputOptions): UseVoiceInputReturn {
  const [isListening, setIsListening] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [interimTranscript, setInterimTranscript] = useState('')
  const [error, setError] = useState<string | null>(null)

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const recordingTimerRef = useRef<number | null>(null)
  const transcribeAbortRef = useRef<AbortController | null>(null)
  const cancelledRef = useRef(false)
  const sessionTokenRef = useRef(0)

  const onFinalRef = useRef(onFinalTranscript)
  const aiConfigRef = useRef(aiConfig)
  const contextHintRef = useRef(contextHint)

  useEffect(() => {
    onFinalRef.current = onFinalTranscript
  }, [onFinalTranscript])

  useEffect(() => {
    aiConfigRef.current = aiConfig
  }, [aiConfig])

  useEffect(() => {
    contextHintRef.current = contextHint
  }, [contextHint])

  const aiTarget = aiConfig ? resolveVoiceTranscriptionTarget(aiConfig) : null
  const requestedEngine = aiConfig?.voiceEngine ?? 'auto'
  const canUseMediaRecorder = hasMediaRecorderSupport()
  const useAiMode =
    requestedEngine !== 'browser' && aiTarget !== null && canUseMediaRecorder

  const activeEngine: 'ai' | 'browser' = useAiMode ? 'ai' : 'browser'
  const engineLabel =
    useAiMode && aiTarget ? aiTarget.label : 'Browser Speech'

  const effectiveVoiceLanguage: SupportedLocale =
    aiConfig?.voiceLanguage && aiConfig.voiceLanguage !== 'auto'
      ? aiConfig.voiceLanguage
      : language

  const isSupported = useAiMode
    ? true
    : getSpeechRecognitionCtor() !== null

  const clearTimer = useCallback(() => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current)
      recordingTimerRef.current = null
    }
  }, [])

  const stopMediaStream = useCallback(() => {
    const stream = mediaStreamRef.current
    mediaStreamRef.current = null
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          // Ignore track stop errors
        }
      }
    }
  }, [])

  const cleanupRecognition = useCallback((mode: 'stop' | 'abort') => {
    const rec = recognitionRef.current
    recognitionRef.current = null
    if (rec) {
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      try {
        if (mode === 'abort') rec.abort()
        else rec.stop()
      } catch {
        // Ignore browser errors when already stopped
      }
    }
    setIsListening(false)
    setInterimTranscript('')
  }, [])

  const cancel = useCallback(() => {
    sessionTokenRef.current += 1
    cancelledRef.current = true
    clearTimer()

    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort()
      transcribeAbortRef.current = null
    }

    const recorder = mediaRecorderRef.current
    mediaRecorderRef.current = null
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        // Ignore stop errors
      }
    }
    audioChunksRef.current = []
    stopMediaStream()

    cleanupRecognition('abort')
    setIsTranscribing(false)
    setRecordingSeconds(0)
  }, [clearTimer, cleanupRecognition, stopMediaStream])

  const stop = useCallback(() => {
    clearTimer()
    const recorder = mediaRecorderRef.current
    if (recorder) {
      mediaRecorderRef.current = null
      setIsListening(false)
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          stopMediaStream()
        }
      } else {
        stopMediaStream()
      }
      return
    }
    cleanupRecognition('stop')
  }, [clearTimer, cleanupRecognition, stopMediaStream])

  const startAiRecording = useCallback(async () => {
    const currentAiConfig = aiConfigRef.current
    if (!currentAiConfig) return

    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser')
      return
    }

    cancel()
    cancelledRef.current = false
    const myToken = sessionTokenRef.current
    setError(null)
    setInterimTranscript('')
    setRecordingSeconds(0)

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      if (sessionTokenRef.current === myToken) {
        setError(mapMediaError(err))
      }
      return
    }

    if (sessionTokenRef.current !== myToken || cancelledRef.current) {
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          // Ignore
        }
      }
      return
    }

    mediaStreamRef.current = stream
    audioChunksRef.current = []

    const mimeType = pickSupportedAudioMime()
    let recorder: MediaRecorder
    try {
      recorder = mimeType
        ? new window.MediaRecorder(stream, { mimeType })
        : new window.MediaRecorder(stream)
    } catch (err) {
      stopMediaStream()
      setError(mapMediaError(err))
      return
    }

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        audioChunksRef.current.push(event.data)
      }
    }

    recorder.onerror = () => {
      clearTimer()
      stopMediaStream()
      mediaRecorderRef.current = null
      setIsListening(false)
      setError('Audio recording error')
    }

    recorder.onstop = () => {
      clearTimer()
      stopMediaStream()
      const chunks = audioChunksRef.current
      audioChunksRef.current = []
      setIsListening(false)

      if (cancelledRef.current) {
        return
      }

      const blob = new Blob(chunks, {
        type: recorder.mimeType || mimeType || 'audio/webm',
      })
      if (blob.size === 0) {
        setError('No audio recorded')
        return
      }

      const latestAiConfig = aiConfigRef.current
      if (!latestAiConfig) return

      const controller = new AbortController()
      transcribeAbortRef.current = controller
      setIsTranscribing(true)

      void transcribeAudioWithAi({
        audioBlob: blob,
        config: latestAiConfig,
        language: effectiveVoiceLanguage,
        contextHint: contextHintRef.current,
        signal: controller.signal,
      })
        .then((transcript) => {
          if (cancelledRef.current) return
          if (!transcript) {
            setError('No speech detected')
            return
          }
          onFinalRef.current(transcript)
        })
        .catch((err) => {
          if (
            cancelledRef.current ||
            (err instanceof DOMException && err.name === 'AbortError')
          ) {
            return
          }
          setError(
            err instanceof Error && err.message
              ? err.message
              : 'Voice transcription failed',
          )
        })
        .finally(() => {
          if (transcribeAbortRef.current === controller) {
            transcribeAbortRef.current = null
          }
          setIsTranscribing(false)
          setRecordingSeconds(0)
        })
    }

    mediaRecorderRef.current = recorder
    try {
      recorder.start()
      setIsListening(true)
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1)
      }, 1000)
    } catch (err) {
      mediaRecorderRef.current = null
      stopMediaStream()
      setError(mapMediaError(err))
    }
  }, [cancel, clearTimer, effectiveVoiceLanguage, stopMediaStream])

  const startBrowserSpeech = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setError('Voice input is not supported in this browser')
      return
    }
    if (recognitionRef.current) {
      cleanupRecognition('abort')
    }

    setError(null)
    setInterimTranscript('')

    const rec = new Ctor()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = LOCALE_TO_BCP47[effectiveVoiceLanguage] ?? 'en-US'

    rec.onresult = (event) => {
      let interim = ''
      let finalChunk = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i]
        const text = res?.[0]?.transcript ?? ''
        if (!text) continue
        if (res.isFinal) {
          finalChunk += text
        } else {
          interim += text
        }
      }
      setInterimTranscript(interim.trim())
      if (finalChunk.trim()) {
        onFinalRef.current(finalChunk.trim())
      }
    }

    rec.onerror = (event) => {
      if (event.error !== 'aborted') {
        setError(mapSpeechError(event.error))
      }
      cleanupRecognition('abort')
    }

    rec.onend = () => {
      recognitionRef.current = null
      setIsListening(false)
      setInterimTranscript('')
    }

    recognitionRef.current = rec
    try {
      rec.start()
      setIsListening(true)
    } catch {
      recognitionRef.current = null
      setIsListening(false)
      setError('Could not start voice input')
    }
  }, [cleanupRecognition, effectiveVoiceLanguage])

  const start = useCallback(() => {
    if (useAiMode) {
      void startAiRecording()
    } else {
      startBrowserSpeech()
    }
  }, [startAiRecording, startBrowserSpeech, useAiMode])

  const toggle = useCallback(() => {
    if (isTranscribing) return
    if (isListening) {
      stop()
    } else {
      start()
    }
  }, [isListening, isTranscribing, start, stop])

  const clearError = useCallback(() => setError(null), [])

  useEffect(() => {
    return () => {
      cancel()
    }
  }, [cancel])

  return {
    isSupported,
    isListening,
    isTranscribing,
    recordingSeconds,
    activeEngine,
    engineLabel,
    interimTranscript,
    error,
    start,
    stop,
    cancel,
    toggle,
    clearError,
  }
}
