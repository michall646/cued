import { memo, useEffect } from 'react'
import {
  Coffee,
  FastForward,
  Pause,
  Play,
  Plus,
  Sparkles,
  X,
} from 'lucide-react'
import { FloatingPortal } from '@/components/FloatingPortal'
import { Button } from '@/components/ui/button'
import {
  formatPomodoroClock,
  usePomodoroClock,
  type PomodoroController,
} from '@/lib/usePomodoro'
import { cn } from '@/lib/utils'

interface PomodoroBreakOverlayProps {
  controller: PomodoroController
  trackingEnabled?: boolean
}

const RING_RADIUS = 70
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export const PomodoroBreakOverlay = memo(function PomodoroBreakOverlay({
  controller,
  trackingEnabled = true,
}: PomodoroBreakOverlayProps) {
  const {
    config,
    phase,
    running,
    phaseTotalSec,
    completedFocusCount,
    overlayMode,
    lastSummary,
    todayStats,
    toggleRun,
    skipPhase,
    extendFocusFromBreak,
    startFocusFromOverlay,
    extendBreakFromOverlay,
    dismissOverlay,
  } = controller

  const secondsLeft = usePomodoroClock(controller)
  const formattedTime = formatPomodoroClock(secondsLeft)

  useEffect(() => {
    if (!overlayMode) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        dismissOverlay()
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [overlayMode, dismissOverlay])

  if (!overlayMode) return null

  const progress = Math.min(
    1,
    Math.max(0, secondsLeft / Math.max(1, phaseTotalSec)),
  )
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress)

  const modCount = completedFocusCount % config.longBreakInterval
  const activeCycleDots =
    lastSummary?.cyclePosition ??
    (completedFocusCount > 0 && modCount === 0
      ? config.longBreakInterval
      : modCount)

  const dailyPct =
    config.dailyGoal > 0
      ? Math.min(100, Math.round((todayStats.sessions / config.dailyGoal) * 100))
      : 0

  const isLongBreak = phase === 'long_break'

  return (
    <FloatingPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pomodoro-break-heading"
        data-testid="pomodoro-break-overlay"
        className="fixed inset-0 z-50 flex items-center justify-center bg-background/92 backdrop-blur-md p-4 sm:p-6 overflow-y-auto"
      >
        <div className="relative w-full max-w-md rounded-2xl border bg-card p-6 sm:p-8 shadow-2xl text-center space-y-6">
          <button
            type="button"
            onClick={dismissOverlay}
            aria-label="Dismiss break screen"
            className="absolute top-4 right-4 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>

          {overlayMode === 'break' ? (
            <>
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/15 px-3 py-1 text-xs font-medium text-warning">
                  <Coffee className="size-3.5" />
                  <span>{isLongBreak ? 'Long Break' : 'Short Break'}</span>
                </div>
                <h2
                  id="pomodoro-break-heading"
                  className="text-xl sm:text-2xl font-semibold tracking-tight"
                >
                  {isLongBreak
                    ? 'You earned a long break'
                    : 'Time to take a break'}
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Step away for a moment, stretch, and let what you studied
                  settle.
                </p>
              </div>

              <div className="relative mx-auto size-44 flex items-center justify-center">
                <svg
                  className="size-full -rotate-90"
                  viewBox="0 0 160 160"
                  aria-hidden="true"
                >
                  <circle
                    cx="80"
                    cy="80"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    className="text-muted/60"
                  />
                  <circle
                    cx="80"
                    cy="80"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={dashOffset}
                    className="text-warning transition-[stroke-dashoffset] duration-300 ease-linear"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-4xl font-semibold tabular-nums tracking-tight">
                    {formattedTime}
                  </span>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground mt-1">
                    {running
                      ? 'Running'
                      : secondsLeft === phaseTotalSec
                        ? 'Ready'
                        : 'Paused'}
                  </span>
                </div>
              </div>

              {lastSummary && (
                <div
                  data-testid="pomodoro-break-recap"
                  className="grid grid-cols-3 divide-x rounded-xl border bg-muted/30 py-2.5"
                >
                  <div className="px-2">
                    <div className="text-sm font-semibold tabular-nums">
                      {Math.max(1, Math.round(lastSummary.durationSec / 60))}m
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Focused
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-sm font-semibold tabular-nums">
                      {lastSummary.cardsReviewed}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Cards
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-sm font-semibold tabular-nums">
                      {lastSummary.accuracyPercent !== null
                        ? `${lastSummary.accuracyPercent}%`
                        : '—'}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Recalled
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-center gap-2">
                  <div
                    className="flex items-center gap-1.5"
                    aria-label={`Cycle progress: ${activeCycleDots} of ${config.longBreakInterval}`}
                  >
                    {Array.from({ length: config.longBreakInterval }).map(
                      (_, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            'size-2 rounded-full transition-colors',
                            idx < activeCycleDots
                              ? 'bg-warning'
                              : 'bg-muted-foreground/25',
                          )}
                        />
                      ),
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {isLongBreak || activeCycleDots === config.longBreakInterval
                      ? 'Long break earned'
                      : `Session ${activeCycleDots} of ${config.longBreakInterval}`}
                  </span>
                </div>

                {config.dailyGoal > 0 && (
                  <div className="space-y-1.5 text-left">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Daily Pomodoro goal</span>
                      <span className="tabular-nums font-medium text-foreground">
                        {trackingEnabled
                          ? `${todayStats.sessions} / ${config.dailyGoal} sessions`
                          : 'Tracking paused'}
                      </span>
                    </div>
                    {trackingEnabled && (
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-[width] duration-300"
                          style={{ width: `${dailyPct}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-1">
                <Button
                  type="button"
                  size="lg"
                  className="w-full gap-2"
                  onClick={toggleRun}
                >
                  {running ? (
                    <>
                      <Pause className="size-4" />
                      <span>Pause Break</span>
                    </>
                  ) : (
                    <>
                      <Play className="size-4" />
                      <span>Start Break</span>
                    </>
                  )}
                </Button>

                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1 text-xs"
                    onClick={() => extendFocusFromBreak(5)}
                  >
                    <Plus className="size-3.5" />
                    <span>5m Focus</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1 text-xs"
                    onClick={() => skipPhase(true)}
                  >
                    <FastForward className="size-3.5" />
                    <span>Skip Break</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted-foreground"
                    onClick={dismissOverlay}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/15 px-3 py-1 text-xs font-medium text-success">
                  <Sparkles className="size-3.5" />
                  <span>Break Complete</span>
                </div>
                <h2
                  id="pomodoro-break-heading"
                  className="text-xl sm:text-2xl font-semibold tracking-tight"
                >
                  Break&apos;s over — ready to focus?
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Start your next {config.focusMin}-minute focus session
                  whenever you&apos;re ready.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-center gap-2">
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: config.longBreakInterval }).map(
                      (_, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            'size-2 rounded-full transition-colors',
                            idx < activeCycleDots
                              ? 'bg-success'
                              : 'bg-muted-foreground/25',
                          )}
                        />
                      ),
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {activeCycleDots} / {config.longBreakInterval} in cycle
                  </span>
                </div>

                {config.dailyGoal > 0 && trackingEnabled && (
                  <div className="space-y-1.5 text-left">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Daily Pomodoro goal</span>
                      <span className="tabular-nums font-medium text-foreground">
                        {todayStats.sessions} / {config.dailyGoal} sessions
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-success transition-[width] duration-300"
                        style={{ width: `${dailyPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-1">
                <Button
                  type="button"
                  size="lg"
                  className="w-full gap-2"
                  onClick={startFocusFromOverlay}
                >
                  <Play className="size-4" />
                  <span>Start Focus ({config.focusMin}:00)</span>
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1 text-xs"
                    onClick={() => extendBreakFromOverlay(5)}
                  >
                    <Plus className="size-3.5" />
                    <span>5m Break</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted-foreground"
                    onClick={dismissOverlay}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </FloatingPortal>
  )
})
