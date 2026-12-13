// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PomodoroBreakOverlay } from '@/components/PomodoroBreakOverlay'
import type { PomodoroController } from '@/lib/usePomodoro'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function createMockController(
  overrides: Partial<PomodoroController> = {},
): PomodoroController {
  return {
    config: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      longBreakInterval: 4,
      dailyGoal: 4,
      autoStart: false,
      autoStartOnReview: false,
      waitForCard: true,
    },
    phase: 'short_break',
    running: false,
    phaseTotalSec: 300,
    completedFocusCount: 1,
    breakDeferred: false,
    overlayMode: 'break',
    lastSummary: {
      durationSec: 25 * 60,
      cardsReviewed: 18,
      recalledCount: 16,
      accuracyPercent: 89,
      startedAt: 1000,
      completedAt: 1000 + 25 * 60_000,
      targetRemId: 'doc-1',
      nextBreakPhase: 'short_break',
      cyclePosition: 1,
      cycleLength: 4,
      logId: 'log-1',
    },
    todayStats: { sessions: 2, minutes: 50 },
    subscribeClock: () => () => {},
    getSecondsLeft: () => 300,
    durationForPhase: () => 300,
    toggleRun: vi.fn(),
    switchPhase: vi.fn(),
    resetPhase: vi.fn(),
    skipPhase: vi.fn(),
    extendCurrentPhase: vi.fn(),
    extendFocusFromBreak: vi.fn(),
    startBreakNow: vi.fn(),
    startFocusFromOverlay: vi.fn(),
    extendBreakFromOverlay: vi.fn(),
    openBreakOverlay: vi.fn(),
    dismissOverlay: vi.fn(),
    applyPreset: vi.fn(),
    updateField: vi.fn(),
    setAutoStart: vi.fn(),
    setAutoStartOnReview: vi.fn(),
    setWaitForCard: vi.fn(),
    setReviewCardActive: vi.fn(),
    notifyCardCompleted: vi.fn(),
    triggerDeferredBreak: vi.fn(),
    notifyReviewSessionEntered: vi.fn(),
    ...overrides,
  }
}

describe('PomodoroBreakOverlay', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
    document.body.innerHTML = ''
  })

  it('renders nothing when overlayMode is null', () => {
    const root = createRoot(container)
    act(() => {
      root.render(
        <PomodoroBreakOverlay
          controller={createMockController({ overlayMode: null })}
        />,
      )
    })

    expect(
      document.body.querySelector('[data-testid="pomodoro-break-overlay"]'),
    ).toBeNull()

    act(() => {
      root.unmount()
    })
  })

  it('renders break screen with recap stats, daily goal, and triggers actions', () => {
    const controller = createMockController()
    const root = createRoot(container)
    act(() => {
      root.render(<PomodoroBreakOverlay controller={controller} />)
    })

    const dialog = document.body.querySelector(
      '[data-testid="pomodoro-break-overlay"]',
    ) as HTMLElement
    expect(dialog).toBeTruthy()
    expect(dialog.textContent).toContain('Time to take a break')
    expect(dialog.textContent).toContain('05:00')
    expect(dialog.textContent).toContain('25m')
    expect(dialog.textContent).toContain('18')
    expect(dialog.textContent).toContain('89%')
    expect(dialog.textContent).toContain('2 / 4 sessions')

    const findBtn = (label: string) =>
      Array.from(dialog.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(label),
      ) as HTMLButtonElement

    act(() => {
      findBtn('Start Break').click()
      findBtn('5m Focus').click()
      findBtn('Skip Break').click()
      findBtn('Dismiss').click()
    })

    expect(controller.toggleRun).toHaveBeenCalledTimes(1)
    expect(controller.extendFocusFromBreak).toHaveBeenCalledWith(5)
    expect(controller.skipPhase).toHaveBeenCalledWith(true)
    expect(controller.dismissOverlay).toHaveBeenCalledTimes(1)

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(controller.dismissOverlay).toHaveBeenCalledTimes(2)

    act(() => {
      root.unmount()
    })
  })

  it('renders break_done prompt and handles Start Focus and +5m Break', () => {
    const controller = createMockController({
      overlayMode: 'break_done',
      phase: 'focus',
    })
    const root = createRoot(container)
    act(() => {
      root.render(<PomodoroBreakOverlay controller={controller} />)
    })

    const dialog = document.body.querySelector(
      '[data-testid="pomodoro-break-overlay"]',
    ) as HTMLElement
    expect(dialog.textContent).toContain("Break's over — ready to focus?")
    expect(dialog.textContent).toContain('Start Focus (25:00)')

    const findBtn = (label: string) =>
      Array.from(dialog.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(label),
      ) as HTMLButtonElement

    act(() => {
      findBtn('Start Focus').click()
      findBtn('5m Break').click()
    })

    expect(controller.startFocusFromOverlay).toHaveBeenCalledTimes(1)
    expect(controller.extendBreakFromOverlay).toHaveBeenCalledWith(5)

    act(() => {
      root.unmount()
    })
  })
})
