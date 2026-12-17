import { memo, useCallback, useEffect, useRef, useState } from 'react'
import {
  Coffee,
  FastForward,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react'
import { FloatingPortal } from '@/components/FloatingPortal'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useFloatingPosition } from '@/lib/useFloatingPosition'
import {
  POMODORO_PRESETS,
  formatPomodoroClock,
  usePomodoroClock,
  type PomodoroController,
} from '@/lib/usePomodoro'
import { cn } from '@/lib/utils'

interface PomodoroWidgetProps {
  controller: PomodoroController
  trackingEnabled?: boolean
  variant?: 'header' | 'review'
  onOpenChange?: (open: boolean) => void
}

export const PomodoroWidget = memo(function PomodoroWidget({
  controller,
  trackingEnabled = true,
  variant = 'header',
  onOpenChange,
}: PomodoroWidgetProps) {
  const [open, setOpen] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)
  const { floatingRef, style } = useFloatingPosition({
    open,
    anchorRef: popoverRef,
    preferredPlacement: 'bottom',
    align: 'end',
    offset: 8,
    margin: 10,
    fallbackWidth: 304,
    fallbackHeight: 460,
  })

  const updateOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setOpen((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next
        return resolved
      })
    },
    [],
  )

  useEffect(() => {
    onOpenChange?.(open)
  }, [open, onOpenChange])

  const secondsLeft = usePomodoroClock(controller)
  const formattedTime = formatPomodoroClock(secondsLeft)

  const {
    config,
    phase,
    running,
    completedFocusCount,
    breakDeferred,
    overlayMode,
    todayStats,
    toggleRun,
    switchPhase,
    resetPhase,
    skipPhase,
    extendCurrentPhase,
    openBreakOverlay,
    triggerDeferredBreak,
    applyPreset,
    updateField,
    setAutoStart,
    setAutoStartOnReview,
    setWaitForCard,
  } = controller

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as Node
      if (
        !popoverRef.current?.contains(target) &&
        !floatingRef.current?.contains(target)
      ) {
        updateOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        updateOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open, floatingRef, updateOpen])

  const phaseLabel =
    phase === 'focus'
      ? 'Focus'
      : phase === 'short_break'
        ? 'Short Break'
        : 'Long Break'

  const cycleProgress = completedFocusCount % config.longBreakInterval
  const dailyPct =
    config.dailyGoal > 0
      ? Math.min(100, Math.round((todayStats.sessions / config.dailyGoal) * 100))
      : 0

  return (
    <div className="relative" ref={popoverRef}>
      {variant === 'review' ? (
        breakDeferred ? (
          <button
            type="button"
            data-testid="review-pomo-break-ready"
            onClick={triggerDeferredBreak}
            title="Focus block finished — take your break"
            className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/15 px-2.5 py-1 sm:py-0.5 text-[11px] font-medium text-warning hover:bg-warning/25 transition-colors cursor-pointer shrink-0"
          >
            <span className="size-1.5 rounded-full bg-warning animate-pulse" />
            <Coffee className="size-3.5" />
            <span>Break ready</span>
          </button>
        ) : running || phase !== 'focus' ? (
          <button
            type="button"
            data-testid="review-pomo-trigger"
            onClick={() => updateOpen((prev) => !prev)}
            aria-label={`Pomodoro timer: ${formattedTime} (${phaseLabel})`}
            title="Pomodoro timer controls"
            className="inline-flex items-center gap-1.5 rounded-full border border-transparent sm:border bg-accent/70 sm:bg-card/80 px-2 py-1 sm:py-0.5 text-[11px] font-medium tabular-nums hover:bg-accent transition-colors cursor-pointer shrink-0"
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                phase === 'focus'
                  ? running
                    ? 'bg-success animate-pulse'
                    : 'bg-primary'
                  : running
                    ? 'bg-warning animate-pulse'
                    : 'bg-warning',
              )}
            />
            <span>{formattedTime}</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="review-pomo-trigger"
            onClick={() => updateOpen((prev) => !prev)}
            aria-label="Pomodoro timer"
            title="Pomodoro timer"
            className="inline-flex items-center gap-1 rounded-full border border-transparent sm:border bg-transparent sm:bg-card/80 px-1.5 sm:px-2 py-1 sm:py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer shrink-0"
          >
            <Timer className="size-3.5" />
            <span className="sr-only sm:not-sr-only tabular-nums">
              {formattedTime}
            </span>
          </button>
        )
      ) : breakDeferred ? (
        <button
          type="button"
          data-testid="header-pomo-break-ready"
          onClick={triggerDeferredBreak}
          title="Focus block finished — take your break"
          className="h-8 px-2.5 rounded-full border border-warning/40 bg-warning/15 text-warning inline-flex items-center gap-1.5 text-xs font-medium hover:bg-warning/25 transition-colors cursor-pointer"
        >
          <span className="size-1.5 rounded-full bg-warning animate-pulse" />
          <Coffee className="size-3.5" />
          <span>Break ready</span>
        </button>
      ) : (
        <>
          {/* Mobile compact trigger: icon when idle, slim pill when running */}
          <div className="sm:hidden flex items-center">
            {running ? (
              <button
                type="button"
                onClick={() => updateOpen((prev) => !prev)}
                aria-label="Pomodoro timer running"
                title="Pomodoro timer running"
                className="h-8 px-2 rounded-full bg-accent/80 text-foreground inline-flex items-center gap-1.5 text-xs font-medium tabular-nums hover:bg-accent transition-colors cursor-pointer"
              >
                <span
                  className={cn(
                    'size-1.5 rounded-full animate-pulse',
                    phase === 'focus' ? 'bg-success' : 'bg-warning',
                  )}
                />
                <span>{formattedTime}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => updateOpen((prev) => !prev)}
                aria-label="Pomodoro timer"
                title="Pomodoro timer settings"
                className="size-9 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
              >
                <Timer className="size-4" />
              </button>
            )}
          </div>

          {/* Desktop split pill trigger */}
          <div className="hidden sm:flex items-center rounded-md border bg-card/80 h-8 overflow-hidden">
            <button
              type="button"
              onClick={() => updateOpen((prev) => !prev)}
              title="Pomodoro timer settings"
              className="flex items-center gap-1.5 px-2.5 h-full text-xs font-medium hover:bg-accent transition-colors cursor-pointer"
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  phase === 'focus'
                    ? running
                      ? 'bg-success animate-pulse'
                      : 'bg-primary'
                    : 'bg-warning',
                )}
              />
              <Timer className="size-3.5 text-muted-foreground" />
              <span className="tabular-nums">{formattedTime}</span>
            </button>

            <button
              type="button"
              aria-label={running ? 'Pause Pomodoro' : 'Start Pomodoro'}
              onClick={toggleRun}
              className="h-full px-2 border-l text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
            >
              {running ? (
                <Pause className="size-3.5" />
              ) : (
                <Play className="size-3.5" />
              )}
            </button>
          </div>
        </>
      )}

      {open && (
        <FloatingPortal>
          <div
            ref={floatingRef}
            style={style}
            data-testid="pomodoro-popover"
            className="w-[min(19rem,calc(100vw-20px))] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-xl border bg-popover p-3.5 sm:p-4 text-popover-foreground shadow-xl z-50 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Pomodoro Timer
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => skipPhase(false)}
                  title="Skip to next phase"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <FastForward className="size-3" />
                  <span>Skip</span>
                </button>
                <button
                  type="button"
                  onClick={resetPhase}
                  title="Reset current phase"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <RotateCcw className="size-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {breakDeferred && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/10 px-2.5 py-2 text-xs">
                <span className="font-medium text-warning">
                  Focus complete — ready for a break
                </span>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2.5 text-xs shrink-0"
                  onClick={() => {
                    updateOpen(false)
                    triggerDeferredBreak()
                  }}
                >
                  Take break
                </Button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    'size-2 rounded-full shrink-0',
                    phase === 'focus'
                      ? running
                        ? 'bg-success animate-pulse'
                        : 'bg-primary'
                      : 'bg-warning',
                  )}
                />
                <div className="min-w-0">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground leading-none">
                    {phaseLabel}
                  </div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5">
                    {formattedTime}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2 text-xs"
                  title="Add 5 minutes"
                  onClick={() => extendCurrentPhase(5)}
                >
                  +5m
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={running ? 'outline' : 'default'}
                  className="h-8 px-2.5 text-xs gap-1"
                  onClick={toggleRun}
                >
                  {running ? (
                    <>
                      <Pause className="size-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="size-3.5" />
                      <span>Start</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            {phase !== 'focus' && overlayMode === null && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-7 text-xs gap-1.5"
                onClick={() => {
                  updateOpen(false)
                  openBreakOverlay()
                }}
              >
                <Maximize2 className="size-3" />
                <span>Open break screen</span>
              </Button>
            )}

            <div
              role="group"
              aria-label="Timer phase"
              className="grid grid-cols-3 gap-1"
            >
              {(
                [
                  ['focus', 'Focus'],
                  ['short_break', 'Short'],
                  ['long_break', 'Long'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={phase === key}
                  onClick={() => switchPhase(key)}
                  className={cn(
                    'rounded-md py-2 sm:py-1.5 text-xs font-medium border transition-colors cursor-pointer',
                    phase === key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground hover:bg-accent',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <div className="flex items-center gap-1">
                {Array.from({ length: config.longBreakInterval }).map(
                  (_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'size-1.5 rounded-full',
                        idx < cycleProgress
                          ? 'bg-primary'
                          : 'bg-muted-foreground/25',
                      )}
                    />
                  ),
                )}
              </div>
              <span className="tabular-nums">
                {cycleProgress} / {config.longBreakInterval} before long break
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-muted-foreground">
                Presets
              </div>
              <div className="grid grid-cols-3 gap-1">
                {POMODORO_PRESETS.map((p) => {
                  const isActive =
                    config.focusMin === p.focusMin &&
                    config.shortBreakMin === p.shortBreakMin &&
                    config.longBreakMin === p.longBreakMin
                  return (
                    <Button
                      key={p.label}
                      aria-pressed={isActive}
                      variant={isActive ? 'default' : 'outline'}
                      size="sm"
                      className={cn(
                        'h-8 sm:h-7 text-xs',
                        isActive && 'font-semibold',
                      )}
                      onClick={() =>
                        applyPreset(p.focusMin, p.shortBreakMin, p.longBreakMin)
                      }
                    >
                      {p.label}
                    </Button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['focusMin', 'Focus (m)', 1, 180],
                    ['shortBreakMin', 'Short (m)', 1, 60],
                    ['longBreakMin', 'Long (m)', 1, 120],
                  ] as const
                ).map(([field, label, min, max]) => (
                  <label key={field} className="space-y-1">
                    <span className="block text-[10px] text-muted-foreground">
                      {label}
                    </span>
                    <input
                      type="number"
                      min={min}
                      max={max}
                      value={config[field]}
                      onChange={(e) =>
                        updateField(field, Number(e.target.value))
                      }
                      className="w-full rounded border bg-background px-2 py-1 text-base sm:text-xs outline-none focus:ring-1 focus:ring-ring"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[10px] text-muted-foreground">
                    Cycle (sessions)
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={12}
                    value={config.longBreakInterval}
                    onChange={(e) =>
                      updateField('longBreakInterval', Number(e.target.value))
                    }
                    className="w-full rounded border bg-background px-2 py-1 text-base sm:text-xs outline-none focus:ring-1 focus:ring-ring"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] text-muted-foreground">
                    Daily goal (0 = off)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={config.dailyGoal}
                    onChange={(e) =>
                      updateField('dailyGoal', Number(e.target.value))
                    }
                    className="w-full rounded border bg-background px-2 py-1 text-base sm:text-xs outline-none focus:ring-1 focus:ring-ring"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2 border-t pt-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Auto-start next interval
                </span>
                <Switch
                  aria-label="Auto-start next interval"
                  checked={config.autoStart}
                  onCheckedChange={setAutoStart}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Auto-start in review queue
                </span>
                <Switch
                  aria-label="Auto-start in review queue"
                  checked={config.autoStartOnReview}
                  onCheckedChange={setAutoStartOnReview}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Finish current card before break
                </span>
                <Switch
                  aria-label="Finish current card before break"
                  checked={config.waitForCard}
                  onCheckedChange={setWaitForCard}
                />
              </div>
            </div>

            <div className="border-t pt-2.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span>Today: {todayStats.minutes}m focused</span>
                <span className="tabular-nums">
                  {!trackingEnabled
                    ? 'Tracking paused'
                    : config.dailyGoal > 0
                      ? `${todayStats.sessions} / ${config.dailyGoal} sessions`
                      : `${todayStats.sessions} session${todayStats.sessions === 1 ? '' : 's'}`}
                </span>
              </div>
              {trackingEnabled && config.dailyGoal > 0 && (
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${dailyPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        </FloatingPortal>
      )}
    </div>
  )
})
