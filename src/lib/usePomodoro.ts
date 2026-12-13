import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  recordPomodoroSession,
  updatePomodoroSession,
} from '@/db/pomoRepository'
import { safeLocalStorageGet, safeLocalStorageSet } from '@/lib/storageHealth'
import type { PomodoroLog, ReviewLog } from '@/types/domain'

export type TimerPhase = 'focus' | 'short_break' | 'long_break'
export type PomodoroOverlayMode = 'break' | 'break_done' | null

export const POMODORO_PRESETS = [
  { label: '25 / 5', focusMin: 25, shortBreakMin: 5, longBreakMin: 15 },
  { label: '50 / 10', focusMin: 50, shortBreakMin: 10, longBreakMin: 20 },
  { label: '15 / 3', focusMin: 15, shortBreakMin: 3, longBreakMin: 10 },
] as const

export interface PomodoroConfig {
  focusMin: number
  shortBreakMin: number
  longBreakMin: number
  longBreakInterval: number
  dailyGoal: number
  autoStart: boolean
  autoStartOnReview: boolean
  waitForCard: boolean
}

export interface FocusSessionSummary {
  durationSec: number
  cardsReviewed: number
  recalledCount: number
  accuracyPercent: number | null
  startedAt: number
  completedAt: number
  targetRemId: string | null
  nextBreakPhase: 'short_break' | 'long_break'
  cyclePosition: number
  cycleLength: number
  logId: string | null
}

export interface PomodoroController {
  config: PomodoroConfig
  phase: TimerPhase
  running: boolean
  phaseTotalSec: number
  completedFocusCount: number
  breakDeferred: boolean
  overlayMode: PomodoroOverlayMode
  lastSummary: FocusSessionSummary | null
  todayStats: { sessions: number; minutes: number }
  subscribeClock: (listener: () => void) => () => void
  getSecondsLeft: () => number
  durationForPhase: (targetPhase: TimerPhase, cfg?: PomodoroConfig) => number
  toggleRun: () => void
  switchPhase: (nextPhase: TimerPhase, nextCfg?: PomodoroConfig) => void
  resetPhase: () => void
  skipPhase: (autoRunNext?: boolean) => void
  extendCurrentPhase: (minutes?: number) => void
  extendFocusFromBreak: (minutes?: number) => void
  startBreakNow: () => void
  startFocusFromOverlay: () => void
  extendBreakFromOverlay: (minutes?: number) => void
  openBreakOverlay: () => void
  dismissOverlay: () => void
  applyPreset: (
    focusMin: number,
    shortBreakMin: number,
    longBreakMin: number,
  ) => void
  updateField: (
    field:
      | 'focusMin'
      | 'shortBreakMin'
      | 'longBreakMin'
      | 'longBreakInterval'
      | 'dailyGoal',
    value: number,
  ) => void
  setAutoStart: (autoStart: boolean) => void
  setAutoStartOnReview: (autoStartOnReview: boolean) => void
  setWaitForCard: (waitForCard: boolean) => void
  setReviewCardActive: (active: boolean) => void
  notifyCardCompleted: () => void
  triggerDeferredBreak: () => void
  notifyReviewSessionEntered: () => void
}

const PREFS_KEY = 'opencard-pomo-prefs'
const STATE_KEY = 'opencard-pomo-state'

const DEFAULT_CONFIG: PomodoroConfig = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakInterval: 4,
  dailyGoal: 4,
  autoStart: false,
  autoStartOnReview: false,
  waitForCard: true,
}

interface PersistedPomodoroState {
  phase: TimerPhase
  running: boolean
  endsAt: number | null
  remainingSec: number
  phaseTotalSec: number
  completedFocusCount: number
  focusStartedAt: number | null
  extendedSec: number
  breakDeferred?: boolean
  dayKey: string
}

interface InitialRuntimeState {
  phase: TimerPhase
  running: boolean
  endsAt: number | null
  remainingSec: number
  phaseTotalSec: number
  completedFocusCount: number
  focusStartedAt: number | null
  extendedSec: number
  breakDeferred: boolean
  pendingRestoredCompletion: boolean
}

function clampInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

export function getLocalDayKey(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function getLocalDayStartMs(now: number): number {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function durationForPhaseValue(
  targetPhase: TimerPhase,
  cfg: PomodoroConfig,
): number {
  if (targetPhase === 'focus') return cfg.focusMin * 60
  if (targetPhase === 'short_break') return cfg.shortBreakMin * 60
  return cfg.longBreakMin * 60
}

function loadPrefs(): PomodoroConfig {
  try {
    const raw = safeLocalStorageGet(PREFS_KEY)
    if (!raw) return DEFAULT_CONFIG
    const parsed = JSON.parse(raw) as Partial<PomodoroConfig>
    const rawGoal = Number(parsed.dailyGoal)
    return {
      focusMin: clampInt(parsed.focusMin, DEFAULT_CONFIG.focusMin, 1, 180),
      shortBreakMin: clampInt(
        parsed.shortBreakMin,
        DEFAULT_CONFIG.shortBreakMin,
        1,
        60,
      ),
      longBreakMin: clampInt(
        parsed.longBreakMin,
        DEFAULT_CONFIG.longBreakMin,
        1,
        120,
      ),
      longBreakInterval: clampInt(
        parsed.longBreakInterval,
        DEFAULT_CONFIG.longBreakInterval,
        2,
        12,
      ),
      dailyGoal: Number.isFinite(rawGoal)
        ? Math.min(20, Math.max(0, Math.round(rawGoal)))
        : DEFAULT_CONFIG.dailyGoal,
      autoStart: Boolean(parsed.autoStart),
      autoStartOnReview: Boolean(parsed.autoStartOnReview),
      waitForCard:
        parsed.waitForCard === undefined ? true : Boolean(parsed.waitForCard),
    }
  } catch {
    return DEFAULT_CONFIG
  }
}

function isValidPhase(value: unknown): value is TimerPhase {
  return value === 'focus' || value === 'short_break' || value === 'long_break'
}

function loadInitialState(config: PomodoroConfig): InitialRuntimeState {
  const now = Date.now()
  const todayKey = getLocalDayKey(now)
  const defaultSec = durationForPhaseValue('focus', config)
  const fallback: InitialRuntimeState = {
    phase: 'focus',
    running: false,
    endsAt: null,
    remainingSec: defaultSec,
    phaseTotalSec: defaultSec,
    completedFocusCount: 0,
    focusStartedAt: null,
    extendedSec: 0,
    breakDeferred: false,
    pendingRestoredCompletion: false,
  }

  try {
    const raw = safeLocalStorageGet(STATE_KEY)
    if (!raw) return fallback
    const saved = JSON.parse(raw) as Partial<PersistedPomodoroState>
    if (!saved || saved.dayKey !== todayKey || !isValidPhase(saved.phase)) {
      return fallback
    }

    const completedFocusCount = clampInt(saved.completedFocusCount, 0, 0, 1000)
    const phase = saved.phase
    const fallbackPhaseSec = durationForPhaseValue(phase, config)
    const savedTotal = clampInt(saved.phaseTotalSec, fallbackPhaseSec, 1, 86400)

    if (saved.running && typeof saved.endsAt === 'number' && Number.isFinite(saved.endsAt)) {
      const left = Math.ceil((saved.endsAt - now) / 1000)
      if (left > 0) {
        return {
          phase,
          running: true,
          endsAt: saved.endsAt,
          remainingSec: left,
          phaseTotalSec: Math.max(left, savedTotal),
          completedFocusCount,
          focusStartedAt:
            typeof saved.focusStartedAt === 'number' ? saved.focusStartedAt : null,
          extendedSec: clampInt(saved.extendedSec, 0, 0, 86400),
          breakDeferred: false,
          pendingRestoredCompletion: false,
        }
      }
      if (phase === 'focus' && now - saved.endsAt <= 30 * 60_000) {
        return {
          phase: 'focus',
          running: false,
          endsAt: null,
          remainingSec: 0,
          phaseTotalSec: savedTotal,
          completedFocusCount,
          focusStartedAt:
            typeof saved.focusStartedAt === 'number' ? saved.focusStartedAt : null,
          extendedSec: clampInt(saved.extendedSec, 0, 0, 86400),
          breakDeferred: false,
          pendingRestoredCompletion: true,
        }
      }
      return {
        ...fallback,
        completedFocusCount,
      }
    }

    if (saved.breakDeferred && phase === 'focus') {
      return {
        phase: 'focus',
        running: false,
        endsAt: null,
        remainingSec: 0,
        phaseTotalSec: savedTotal,
        completedFocusCount,
        focusStartedAt:
          typeof saved.focusStartedAt === 'number' ? saved.focusStartedAt : null,
        extendedSec: clampInt(saved.extendedSec, 0, 0, 86400),
        breakDeferred: true,
        pendingRestoredCompletion: false,
      }
    }

    const remainingSec = clampInt(saved.remainingSec, fallbackPhaseSec, 0, 86400)
    if (remainingSec <= 0) {
      return {
        ...fallback,
        completedFocusCount,
      }
    }

    return {
      phase,
      running: false,
      endsAt: null,
      remainingSec,
      phaseTotalSec: Math.max(remainingSec, savedTotal),
      completedFocusCount,
      focusStartedAt:
        typeof saved.focusStartedAt === 'number' ? saved.focusStartedAt : null,
      extendedSec: clampInt(saved.extendedSec, 0, 0, 86400),
      breakDeferred: false,
      pendingRestoredCompletion: false,
    }
  } catch {
    return fallback
  }
}

function playChime(kind: 'focus_complete' | 'break_complete') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    const notes =
      kind === 'focus_complete'
        ? [523.25, 659.25, 783.99]
        : [659.25, 880]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.12)
      gain.gain.setValueAtTime(0.001, now + idx * 0.12)
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.12 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.12)
      osc.stop(now + idx * 0.12 + 0.5)
    })

    window.setTimeout(() => {
      if (typeof ctx.close === 'function') {
        void ctx.close().catch(() => {})
      }
    }, 1000)
  } catch {
    // Ignore audio context blocks
  }
}

function sendNotification(title: string, body: string) {
  if (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    new Notification(title, { body })
  }
}

export function formatPomodoroClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function usePomodoroClock(
  controller: Pick<PomodoroController, 'subscribeClock' | 'getSecondsLeft'>,
): number {
  return useSyncExternalStore(
    controller.subscribeClock,
    controller.getSecondsLeft,
    controller.getSecondsLeft,
  )
}

export function usePomodoro(params: {
  activeRemId: string | null
  trackingEnabled: boolean
  pomoLogs: PomodoroLog[]
  reviewLogs: ReviewLog[]
}): PomodoroController {
  const { activeRemId, trackingEnabled, pomoLogs, reviewLogs } = params

  const [boot] = useState(() => {
    const cfg = loadPrefs()
    return { cfg, init: loadInitialState(cfg) }
  })
  const [config, setConfig] = useState<PomodoroConfig>(boot.cfg)
  const initial = boot.init

  const [phase, setPhase] = useState<TimerPhase>(initial.phase)
  const [running, setRunning] = useState<boolean>(initial.running)
  const [phaseTotalSec, setPhaseTotalSec] = useState<number>(
    initial.phaseTotalSec,
  )
  const [completedFocusCount, setCompletedFocusCount] = useState<number>(
    initial.completedFocusCount,
  )
  const [breakDeferred, setBreakDeferred] = useState<boolean>(
    initial.breakDeferred,
  )
  const [overlayMode, setOverlayMode] = useState<PomodoroOverlayMode>(null)
  const [lastSummary, setLastSummary] = useState<FocusSessionSummary | null>(
    null,
  )
  const [dayStartMs, setDayStartMs] = useState<number>(() =>
    getLocalDayStartMs(Date.now()),
  )

  const secondsLeftRef = useRef<number>(initial.remainingSec)
  const endsAtRef = useRef<number | null>(initial.endsAt)
  const focusStartedAtRef = useRef<number | null>(initial.focusStartedAt)
  const extendedSecRef = useRef<number>(initial.extendedSec)
  const extendingLogRef = useRef<{
    id: string | null
    baseDurationSec: number
    cycleCount: number
  } | null>(null)
  const clockListenersRef = useRef<Set<() => void>>(new Set())
  const completingRef = useRef(false)
  const pendingRestoredCompletionRef = useRef(initial.pendingRestoredCompletion)

  // Keep fresh refs for callbacks & timer interval so reviewLogs updates never restart intervals
  const configRef = useRef(config)
  const phaseRef = useRef(phase)
  const runningRef = useRef(running)
  const phaseTotalSecRef = useRef(phaseTotalSec)
  const completedFocusCountRef = useRef(completedFocusCount)
  const breakDeferredRef = useRef(breakDeferred)
  const overlayModeRef = useRef(overlayMode)
  const lastSummaryRef = useRef(lastSummary)
  const activeRemIdRef = useRef(activeRemId)
  const trackingEnabledRef = useRef(trackingEnabled)
  const reviewLogsRef = useRef(reviewLogs)
  const reviewCardActiveRef = useRef(false)

  useEffect(() => {
    configRef.current = config
    phaseRef.current = phase
    runningRef.current = running
    phaseTotalSecRef.current = phaseTotalSec
    completedFocusCountRef.current = completedFocusCount
    breakDeferredRef.current = breakDeferred
    overlayModeRef.current = overlayMode
    lastSummaryRef.current = lastSummary
    activeRemIdRef.current = activeRemId
    trackingEnabledRef.current = trackingEnabled
    reviewLogsRef.current = reviewLogs
  })

  const subscribeClock = useCallback((listener: () => void) => {
    clockListenersRef.current.add(listener)
    return () => {
      clockListenersRef.current.delete(listener)
    }
  }, [])

  const getSecondsLeft = useCallback(() => secondsLeftRef.current, [])

  const emitSecondsLeft = useCallback((next: number) => {
    const clamped = Math.max(0, Math.round(next))
    if (secondsLeftRef.current === clamped) return
    secondsLeftRef.current = clamped
    for (const listener of clockListenersRef.current) {
      listener()
    }
  }, [])

  const persistState = useCallback(
    (overrides?: Partial<PersistedPomodoroState>) => {
      const payload: PersistedPomodoroState = {
        phase: overrides?.phase ?? phaseRef.current,
        running: overrides?.running ?? runningRef.current,
        endsAt:
          overrides?.endsAt !== undefined ? overrides.endsAt : endsAtRef.current,
        remainingSec: overrides?.remainingSec ?? secondsLeftRef.current,
        phaseTotalSec: overrides?.phaseTotalSec ?? phaseTotalSecRef.current,
        completedFocusCount:
          overrides?.completedFocusCount ?? completedFocusCountRef.current,
        focusStartedAt:
          overrides?.focusStartedAt !== undefined
            ? overrides.focusStartedAt
            : focusStartedAtRef.current,
        extendedSec: overrides?.extendedSec ?? extendedSecRef.current,
        breakDeferred:
          overrides?.breakDeferred !== undefined
            ? overrides.breakDeferred
            : breakDeferredRef.current,
        dayKey: getLocalDayKey(Date.now()),
      }
      safeLocalStorageSet(STATE_KEY, JSON.stringify(payload))
    },
    [],
  )

  useEffect(() => {
    safeLocalStorageSet(PREFS_KEY, JSON.stringify(config))
  }, [config])

  // Dynamic local midnight rollover
  useEffect(() => {
    const nextMidnightMs = dayStartMs + 86_400_000
    const delay = Math.max(1000, nextMidnightMs - Date.now() + 500)
    const timer = window.setTimeout(() => {
      const now = Date.now()
      setDayStartMs(getLocalDayStartMs(now))
      completedFocusCountRef.current = 0
      setCompletedFocusCount(0)
      persistState({ completedFocusCount: 0 })
    }, delay)
    return () => window.clearTimeout(timer)
  }, [dayStartMs, persistState])

  const durationForPhase = useCallback(
    (targetPhase: TimerPhase, cfg = configRef.current) =>
      durationForPhaseValue(targetPhase, cfg),
    [],
  )

  const finalizeFocusComplete = useCallback(async () => {
    if (completingRef.current) return
    completingRef.current = true
    try {
      const cfg = configRef.current
      const now = Date.now()
      const baseFocusSec = cfg.focusMin * 60
      const startedAt =
        focusStartedAtRef.current ??
        now - (baseFocusSec + extendedSecRef.current) * 1000

      const sessionReviews = reviewLogsRef.current.filter(
        (log) => log.reviewedAt >= startedAt,
      )
      const cardsReviewed = sessionReviews.length
      const recalledCount = sessionReviews.filter(
        (log) => log.rating !== 1,
      ).length
      const accuracyPercent =
        cardsReviewed > 0
          ? Math.round((recalledCount / cardsReviewed) * 100)
          : null

      let totalDurationSec: number
      let nextCount: number
      let logId: string | null = null

      if (extendingLogRef.current) {
        totalDurationSec =
          extendingLogRef.current.baseDurationSec + extendedSecRef.current
        nextCount = extendingLogRef.current.cycleCount
        logId = extendingLogRef.current.id
        if (trackingEnabledRef.current && logId) {
          await updatePomodoroSession(logId, {
            durationSec: totalDurationSec,
            cardsReviewed,
            completedAt: now,
          })
        }
        extendingLogRef.current = null
      } else {
        totalDurationSec = baseFocusSec + extendedSecRef.current
        if (trackingEnabledRef.current) {
          const entry = await recordPomodoroSession({
            targetRemId: activeRemIdRef.current,
            durationSec: totalDurationSec,
            cardsReviewed,
          })
          logId = entry.id
        }
        nextCount = completedFocusCountRef.current + 1
        completedFocusCountRef.current = nextCount
        setCompletedFocusCount(nextCount)
      }

      extendedSecRef.current = 0
      focusStartedAtRef.current = null
      breakDeferredRef.current = false
      setBreakDeferred(false)

      const nextBreakPhase: 'short_break' | 'long_break' =
        nextCount % cfg.longBreakInterval === 0 ? 'long_break' : 'short_break'
      const cyclePosition = ((nextCount - 1) % cfg.longBreakInterval) + 1

      const summary: FocusSessionSummary = {
        durationSec: totalDurationSec,
        cardsReviewed,
        recalledCount,
        accuracyPercent,
        startedAt,
        completedAt: now,
        targetRemId: activeRemIdRef.current,
        nextBreakPhase,
        cyclePosition,
        cycleLength: cfg.longBreakInterval,
        logId,
      }
      lastSummaryRef.current = summary
      setLastSummary(summary)

      const breakSec = durationForPhaseValue(nextBreakPhase, cfg)
      phaseRef.current = nextBreakPhase
      setPhase(nextBreakPhase)
      phaseTotalSecRef.current = breakSec
      setPhaseTotalSec(breakSec)
      emitSecondsLeft(breakSec)

      overlayModeRef.current = 'break'
      setOverlayMode('break')

      sendNotification(
        'Focus session complete!',
        nextBreakPhase === 'long_break'
          ? 'You earned a long break.'
          : 'Time for a short break.',
      )

      const autoStart = cfg.autoStart
      const nextEndsAt = autoStart ? Date.now() + breakSec * 1000 : null
      endsAtRef.current = nextEndsAt
      runningRef.current = autoStart
      setRunning(autoStart)

      persistState({
        phase: nextBreakPhase,
        running: autoStart,
        endsAt: nextEndsAt,
        remainingSec: breakSec,
        phaseTotalSec: breakSec,
        completedFocusCount: nextCount,
        focusStartedAt: null,
        extendedSec: 0,
        breakDeferred: false,
      })
    } finally {
      completingRef.current = false
    }
  }, [emitSecondsLeft, persistState])

  const handleTimerZero = useCallback(async () => {
    if (completingRef.current) return

    if (phaseRef.current === 'focus') {
      playChime('focus_complete')
      if (reviewCardActiveRef.current && configRef.current.waitForCard) {
        runningRef.current = false
        setRunning(false)
        endsAtRef.current = null
        emitSecondsLeft(0)
        breakDeferredRef.current = true
        setBreakDeferred(true)
        persistState({
          running: false,
          endsAt: null,
          remainingSec: 0,
          breakDeferred: true,
        })
        return
      }
      await finalizeFocusComplete()
      return
    }

    // Break finished
    playChime('break_complete')
    sendNotification('Break finished!', 'Ready to start your next focus block.')

    extendingLogRef.current = null
    extendedSecRef.current = 0
    const cfg = configRef.current
    const focusSec = durationForPhaseValue('focus', cfg)

    phaseRef.current = 'focus'
    setPhase('focus')
    phaseTotalSecRef.current = focusSec
    setPhaseTotalSec(focusSec)
    emitSecondsLeft(focusSec)

    if (cfg.autoStart) {
      const now = Date.now()
      const nextEndsAt = now + focusSec * 1000
      endsAtRef.current = nextEndsAt
      focusStartedAtRef.current = now
      runningRef.current = true
      setRunning(true)
      overlayModeRef.current = null
      setOverlayMode(null)
      persistState({
        phase: 'focus',
        running: true,
        endsAt: nextEndsAt,
        remainingSec: focusSec,
        phaseTotalSec: focusSec,
        focusStartedAt: now,
        extendedSec: 0,
        breakDeferred: false,
      })
    } else {
      endsAtRef.current = null
      focusStartedAtRef.current = null
      runningRef.current = false
      setRunning(false)
      overlayModeRef.current = 'break_done'
      setOverlayMode('break_done')
      persistState({
        phase: 'focus',
        running: false,
        endsAt: null,
        remainingSec: focusSec,
        phaseTotalSec: focusSec,
        focusStartedAt: null,
        extendedSec: 0,
        breakDeferred: false,
      })
    }
  }, [emitSecondsLeft, finalizeFocusComplete, persistState])

  // Trigger completion if restored state had a focus timer expire shortly before reload
  useEffect(() => {
    if (!pendingRestoredCompletionRef.current) return
    pendingRestoredCompletionRef.current = false
    playChime('focus_complete')
    void finalizeFocusComplete()
  }, [finalizeFocusComplete])

  // Wall-clock interval + visibilitychange sync (depends only on `running`)
  useEffect(() => {
    if (!running) return

    const syncClock = () => {
      const endsAt = endsAtRef.current
      if (endsAt === null) return
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      if (next <= 0) {
        window.clearInterval(timer)
        emitSecondsLeft(0)
        void handleTimerZero()
        return
      }
      emitSecondsLeft(next)
    }

    const timer = window.setInterval(syncClock, 250)
    document.addEventListener('visibilitychange', syncClock)
    syncClock()
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', syncClock)
    }
  }, [running, emitSecondsLeft, handleTimerZero])

  const startCurrentPhase = useCallback(() => {
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    ) {
      void Notification.requestPermission()
    }
    const now = Date.now()
    if (secondsLeftRef.current <= 0) {
      const fullSec = durationForPhaseValue(phaseRef.current, configRef.current)
      phaseTotalSecRef.current = fullSec
      setPhaseTotalSec(fullSec)
      emitSecondsLeft(fullSec)
    }
    const nextEndsAt = now + secondsLeftRef.current * 1000
    endsAtRef.current = nextEndsAt
    if (phaseRef.current === 'focus' && focusStartedAtRef.current === null) {
      focusStartedAtRef.current = now
    }
    runningRef.current = true
    setRunning(true)
    persistState({
      running: true,
      endsAt: nextEndsAt,
      remainingSec: secondsLeftRef.current,
      phaseTotalSec: phaseTotalSecRef.current,
      focusStartedAt: focusStartedAtRef.current,
    })
  }, [emitSecondsLeft, persistState])

  const toggleRun = useCallback(() => {
    if (breakDeferredRef.current) {
      void finalizeFocusComplete()
      return
    }
    if (runningRef.current) {
      const remaining =
        endsAtRef.current !== null
          ? Math.max(0, Math.ceil((endsAtRef.current - Date.now()) / 1000))
          : secondsLeftRef.current
      emitSecondsLeft(remaining)
      endsAtRef.current = null
      runningRef.current = false
      setRunning(false)
      persistState({
        running: false,
        endsAt: null,
        remainingSec: remaining,
      })
    } else {
      startCurrentPhase()
    }
  }, [emitSecondsLeft, finalizeFocusComplete, persistState, startCurrentPhase])

  const switchPhase = useCallback(
    (nextPhase: TimerPhase, nextCfg = configRef.current) => {
      const sec = durationForPhaseValue(nextPhase, nextCfg)
      runningRef.current = false
      setRunning(false)
      endsAtRef.current = null
      breakDeferredRef.current = false
      setBreakDeferred(false)
      extendingLogRef.current = null
      extendedSecRef.current = 0
      focusStartedAtRef.current = null
      phaseRef.current = nextPhase
      setPhase(nextPhase)
      phaseTotalSecRef.current = sec
      setPhaseTotalSec(sec)
      emitSecondsLeft(sec)
      if (nextPhase === 'focus') {
        overlayModeRef.current = null
        setOverlayMode(null)
      }
      persistState({
        phase: nextPhase,
        running: false,
        endsAt: null,
        remainingSec: sec,
        phaseTotalSec: sec,
        focusStartedAt: null,
        extendedSec: 0,
        breakDeferred: false,
      })
    },
    [emitSecondsLeft, persistState],
  )

  const resetPhase = useCallback(() => {
    switchPhase(phaseRef.current, configRef.current)
  }, [switchPhase])

  const skipPhase = useCallback(
    (autoRunNext = false) => {
      const cfg = configRef.current
      const curPhase = phaseRef.current
      const nextPhase: TimerPhase =
        curPhase === 'focus'
          ? (completedFocusCountRef.current + 1) % cfg.longBreakInterval === 0
            ? 'long_break'
            : 'short_break'
          : 'focus'
      const sec = durationForPhaseValue(nextPhase, cfg)
      breakDeferredRef.current = false
      setBreakDeferred(false)
      extendingLogRef.current = null
      extendedSecRef.current = 0
      phaseRef.current = nextPhase
      setPhase(nextPhase)
      phaseTotalSecRef.current = sec
      setPhaseTotalSec(sec)
      emitSecondsLeft(sec)

      if (nextPhase === 'focus') {
        overlayModeRef.current = null
        setOverlayMode(null)
      }

      if (autoRunNext) {
        const now = Date.now()
        const nextEndsAt = now + sec * 1000
        endsAtRef.current = nextEndsAt
        focusStartedAtRef.current = nextPhase === 'focus' ? now : null
        runningRef.current = true
        setRunning(true)
        persistState({
          phase: nextPhase,
          running: true,
          endsAt: nextEndsAt,
          remainingSec: sec,
          phaseTotalSec: sec,
          focusStartedAt: focusStartedAtRef.current,
          extendedSec: 0,
          breakDeferred: false,
        })
      } else {
        endsAtRef.current = null
        focusStartedAtRef.current = null
        runningRef.current = false
        setRunning(false)
        persistState({
          phase: nextPhase,
          running: false,
          endsAt: null,
          remainingSec: sec,
          phaseTotalSec: sec,
          focusStartedAt: null,
          extendedSec: 0,
          breakDeferred: false,
        })
      }
    },
    [emitSecondsLeft, persistState],
  )

  const extendCurrentPhase = useCallback(
    (minutes = 5) => {
      const addSec = Math.max(1, Math.round(minutes)) * 60
      const nextLeft = secondsLeftRef.current + addSec
      const nextTotal = Math.max(nextLeft, phaseTotalSecRef.current + addSec)
      phaseTotalSecRef.current = nextTotal
      setPhaseTotalSec(nextTotal)
      emitSecondsLeft(nextLeft)

      if (phaseRef.current === 'focus') {
        extendedSecRef.current += addSec
      }
      if (breakDeferredRef.current) {
        breakDeferredRef.current = false
        setBreakDeferred(false)
      }

      if (runningRef.current && endsAtRef.current !== null) {
        endsAtRef.current += addSec * 1000
      }

      persistState({
        remainingSec: nextLeft,
        phaseTotalSec: nextTotal,
        endsAt: endsAtRef.current,
        extendedSec: extendedSecRef.current,
        breakDeferred: false,
      })
    },
    [emitSecondsLeft, persistState],
  )

  const extendFocusFromBreak = useCallback(
    (minutes = 5) => {
      const addSec = Math.max(1, Math.round(minutes)) * 60
      const summary = lastSummaryRef.current
      const cfg = configRef.current
      const now = Date.now()

      extendingLogRef.current = {
        id: summary?.logId ?? null,
        baseDurationSec: summary?.durationSec ?? cfg.focusMin * 60,
        cycleCount: completedFocusCountRef.current,
      }
      focusStartedAtRef.current = summary?.startedAt ?? now
      extendedSecRef.current = addSec
      breakDeferredRef.current = false
      setBreakDeferred(false)

      phaseRef.current = 'focus'
      setPhase('focus')
      phaseTotalSecRef.current = addSec
      setPhaseTotalSec(addSec)
      emitSecondsLeft(addSec)

      const nextEndsAt = now + addSec * 1000
      endsAtRef.current = nextEndsAt
      runningRef.current = true
      setRunning(true)
      overlayModeRef.current = null
      setOverlayMode(null)

      persistState({
        phase: 'focus',
        running: true,
        endsAt: nextEndsAt,
        remainingSec: addSec,
        phaseTotalSec: addSec,
        focusStartedAt: focusStartedAtRef.current,
        extendedSec: addSec,
        breakDeferred: false,
      })
    },
    [emitSecondsLeft, persistState],
  )

  const startBreakNow = useCallback(() => {
    const cfg = configRef.current
    const nextBreak: 'short_break' | 'long_break' =
      (completedFocusCountRef.current + 1) % cfg.longBreakInterval === 0
        ? 'long_break'
        : 'short_break'
    const sec = durationForPhaseValue(nextBreak, cfg)
    const now = Date.now()
    const nextEndsAt = now + sec * 1000

    breakDeferredRef.current = false
    setBreakDeferred(false)
    extendingLogRef.current = null
    extendedSecRef.current = 0
    focusStartedAtRef.current = null

    phaseRef.current = nextBreak
    setPhase(nextBreak)
    phaseTotalSecRef.current = sec
    setPhaseTotalSec(sec)
    emitSecondsLeft(sec)

    endsAtRef.current = nextEndsAt
    runningRef.current = true
    setRunning(true)
    overlayModeRef.current = 'break'
    setOverlayMode('break')

    persistState({
      phase: nextBreak,
      running: true,
      endsAt: nextEndsAt,
      remainingSec: sec,
      phaseTotalSec: sec,
      focusStartedAt: null,
      extendedSec: 0,
      breakDeferred: false,
    })
  }, [emitSecondsLeft, persistState])

  const startFocusFromOverlay = useCallback(() => {
    const cfg = configRef.current
    const focusSec = durationForPhaseValue('focus', cfg)
    const now = Date.now()

    phaseRef.current = 'focus'
    setPhase('focus')
    phaseTotalSecRef.current = focusSec
    setPhaseTotalSec(focusSec)
    emitSecondsLeft(focusSec)

    const nextEndsAt = now + focusSec * 1000
    endsAtRef.current = nextEndsAt
    focusStartedAtRef.current = now
    extendedSecRef.current = 0
    extendingLogRef.current = null
    breakDeferredRef.current = false
    setBreakDeferred(false)
    runningRef.current = true
    setRunning(true)
    overlayModeRef.current = null
    setOverlayMode(null)

    persistState({
      phase: 'focus',
      running: true,
      endsAt: nextEndsAt,
      remainingSec: focusSec,
      phaseTotalSec: focusSec,
      focusStartedAt: now,
      extendedSec: 0,
      breakDeferred: false,
    })
  }, [emitSecondsLeft, persistState])

  const extendBreakFromOverlay = useCallback(
    (minutes = 5) => {
      const addSec = Math.max(1, Math.round(minutes)) * 60
      const now = Date.now()
      const nextEndsAt = now + addSec * 1000

      phaseRef.current = 'short_break'
      setPhase('short_break')
      phaseTotalSecRef.current = addSec
      setPhaseTotalSec(addSec)
      emitSecondsLeft(addSec)

      endsAtRef.current = nextEndsAt
      focusStartedAtRef.current = null
      extendedSecRef.current = 0
      extendingLogRef.current = null
      runningRef.current = true
      setRunning(true)
      overlayModeRef.current = 'break'
      setOverlayMode('break')

      persistState({
        phase: 'short_break',
        running: true,
        endsAt: nextEndsAt,
        remainingSec: addSec,
        phaseTotalSec: addSec,
        focusStartedAt: null,
        extendedSec: 0,
        breakDeferred: false,
      })
    },
    [emitSecondsLeft, persistState],
  )

  const openBreakOverlay = useCallback(() => {
    overlayModeRef.current = 'break'
    setOverlayMode('break')
  }, [])

  const dismissOverlay = useCallback(() => {
    overlayModeRef.current = null
    setOverlayMode(null)
  }, [])

  const applyPreset = useCallback(
    (focusMin: number, shortBreakMin: number, longBreakMin: number) => {
      const nextCfg: PomodoroConfig = {
        ...configRef.current,
        focusMin: clampInt(focusMin, 25, 1, 180),
        shortBreakMin: clampInt(shortBreakMin, 5, 1, 60),
        longBreakMin: clampInt(longBreakMin, 15, 1, 120),
      }
      configRef.current = nextCfg
      setConfig(nextCfg)

      const sec = durationForPhaseValue(phaseRef.current, nextCfg)
      runningRef.current = false
      setRunning(false)
      endsAtRef.current = null
      focusStartedAtRef.current = null
      extendedSecRef.current = 0
      extendingLogRef.current = null
      breakDeferredRef.current = false
      setBreakDeferred(false)
      phaseTotalSecRef.current = sec
      setPhaseTotalSec(sec)
      emitSecondsLeft(sec)

      persistState({
        running: false,
        endsAt: null,
        remainingSec: sec,
        phaseTotalSec: sec,
        focusStartedAt: null,
        extendedSec: 0,
        breakDeferred: false,
      })
    },
    [emitSecondsLeft, persistState],
  )

  const updateField = useCallback(
    (
      field:
        | 'focusMin'
        | 'shortBreakMin'
        | 'longBreakMin'
        | 'longBreakInterval'
        | 'dailyGoal',
      value: number,
    ) => {
      const limits: Record<typeof field, [number, number, number]> = {
        focusMin: [25, 1, 180],
        shortBreakMin: [5, 1, 60],
        longBreakMin: [15, 1, 120],
        longBreakInterval: [4, 2, 12],
        dailyGoal: [4, 0, 20],
      }
      const [fallback, min, max] = limits[field]
      const val =
        field === 'dailyGoal' && value === 0
          ? 0
          : clampInt(value, fallback, min, max)
      const nextCfg = { ...configRef.current, [field]: val }
      configRef.current = nextCfg
      setConfig(nextCfg)

      if (
        !runningRef.current &&
        (field === 'focusMin' ||
          field === 'shortBreakMin' ||
          field === 'longBreakMin')
      ) {
        const sec = durationForPhaseValue(phaseRef.current, nextCfg)
        phaseTotalSecRef.current = sec
        setPhaseTotalSec(sec)
        emitSecondsLeft(sec)
        persistState({
          remainingSec: sec,
          phaseTotalSec: sec,
        })
      }
    },
    [emitSecondsLeft, persistState],
  )

  const setAutoStart = useCallback((autoStart: boolean) => {
    const nextCfg = { ...configRef.current, autoStart }
    configRef.current = nextCfg
    setConfig(nextCfg)
  }, [])

  const setAutoStartOnReview = useCallback((autoStartOnReview: boolean) => {
    const nextCfg = { ...configRef.current, autoStartOnReview }
    configRef.current = nextCfg
    setConfig(nextCfg)
  }, [])

  const setWaitForCard = useCallback((waitForCard: boolean) => {
    const nextCfg = { ...configRef.current, waitForCard }
    configRef.current = nextCfg
    setConfig(nextCfg)
  }, [])

  const setReviewCardActive = useCallback(
    (active: boolean) => {
      reviewCardActiveRef.current = active
      if (!active && breakDeferredRef.current) {
        void finalizeFocusComplete()
      }
    },
    [finalizeFocusComplete],
  )

  const notifyCardCompleted = useCallback(() => {
    if (breakDeferredRef.current) {
      void finalizeFocusComplete()
    }
  }, [finalizeFocusComplete])

  const triggerDeferredBreak = useCallback(() => {
    if (breakDeferredRef.current) {
      void finalizeFocusComplete()
    }
  }, [finalizeFocusComplete])

  const notifyReviewSessionEntered = useCallback(() => {
    if (
      configRef.current.autoStartOnReview &&
      !runningRef.current &&
      phaseRef.current === 'focus' &&
      !breakDeferredRef.current &&
      overlayModeRef.current === null
    ) {
      startCurrentPhase()
    }
  }, [startCurrentPhase])

  const todayStats = useMemo(() => {
    const todays = pomoLogs.filter((l) => l.completedAt >= dayStartMs)
    const minutes = Math.round(
      todays.reduce((sum, l) => sum + l.durationSec, 0) / 60,
    )
    return {
      sessions: todays.length,
      minutes,
    }
  }, [pomoLogs, dayStartMs])

  return useMemo(
    () => ({
      config,
      phase,
      running,
      phaseTotalSec,
      completedFocusCount,
      breakDeferred,
      overlayMode,
      lastSummary,
      todayStats,
      subscribeClock,
      getSecondsLeft,
      durationForPhase,
      toggleRun,
      switchPhase,
      resetPhase,
      skipPhase,
      extendCurrentPhase,
      extendFocusFromBreak,
      startBreakNow,
      startFocusFromOverlay,
      extendBreakFromOverlay,
      openBreakOverlay,
      dismissOverlay,
      applyPreset,
      updateField,
      setAutoStart,
      setAutoStartOnReview,
      setWaitForCard,
      setReviewCardActive,
      notifyCardCompleted,
      triggerDeferredBreak,
      notifyReviewSessionEntered,
    }),
    [
      config,
      phase,
      running,
      phaseTotalSec,
      completedFocusCount,
      breakDeferred,
      overlayMode,
      lastSummary,
      todayStats,
      subscribeClock,
      getSecondsLeft,
      durationForPhase,
      toggleRun,
      switchPhase,
      resetPhase,
      skipPhase,
      extendCurrentPhase,
      extendFocusFromBreak,
      startBreakNow,
      startFocusFromOverlay,
      extendBreakFromOverlay,
      openBreakOverlay,
      dismissOverlay,
      applyPreset,
      updateField,
      setAutoStart,
      setAutoStartOnReview,
      setWaitForCard,
      setReviewCardActive,
      notifyCardCompleted,
      triggerDeferredBreak,
      notifyReviewSessionEntered,
    ],
  )
}
