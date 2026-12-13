// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as pomoRepo from '@/db/pomoRepository'
import {
  usePomodoro,
  type PomodoroController,
} from '@/lib/usePomodoro'
import type { PomodoroLog, ReviewLog } from '@/types/domain'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Harness(props: {
  activeRemId?: string | null
  trackingEnabled?: boolean
  pomoLogs?: PomodoroLog[]
  reviewLogs?: ReviewLog[]
  onController: (c: PomodoroController) => void
}) {
  const controller = usePomodoro({
    activeRemId: props.activeRemId ?? 'doc-1',
    trackingEnabled: props.trackingEnabled ?? true,
    pomoLogs: props.pomoLogs ?? [],
    reviewLogs: props.reviewLogs ?? [],
  })
  useEffect(() => {
    props.onController(controller)
  }, [controller, props])
  return null
}

function makeReviewLog(reviewedAt: number, rating: 1 | 2 | 3 | 4 = 3): ReviewLog {
  return {
    id: `rl-${reviewedAt}-${rating}`,
    cardId: 'card-1',
    rating,
    elapsedMs: 1200,
    reviewedAt,
    stateBefore: 'new',
    stateAfter: 'learning',
  }
}

describe('usePomodoro v2', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'))
    localStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    container.remove()
  })

  it('tracks wall-clock time accurately across large background jumps', async () => {
    let ctrl!: PomodoroController
    const root = createRoot(container)
    await act(async () => {
      root.render(<Harness onController={(c) => (ctrl = c)} />)
    })

    act(() => {
      ctrl.toggleRun()
    })
    expect(ctrl.running).toBe(true)
    expect(ctrl.getSecondsLeft()).toBe(25 * 60)

    // Simulate a 10-minute background jump without intermediate ticks firing
    act(() => {
      vi.setSystemTime(Date.now() + 10 * 60_000)
      vi.advanceTimersByTime(300)
    })

    expect(ctrl.getSecondsLeft()).toBe(15 * 60)

    await act(async () => {
      root.unmount()
    })
  })

  it('persists running timer state across unmount and remount', async () => {
    let ctrl1!: PomodoroController
    const root1 = createRoot(container)
    await act(async () => {
      root1.render(<Harness onController={(c) => (ctrl1 = c)} />)
    })

    act(() => {
      ctrl1.toggleRun()
    })
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
    })
    expect(ctrl1.getSecondsLeft()).toBe(20 * 60)

    await act(async () => {
      root1.unmount()
    })

    // Advance another 60s while "reloading" the app
    vi.setSystemTime(Date.now() + 60_000)

    let ctrl2!: PomodoroController
    const root2 = createRoot(container)
    await act(async () => {
      root2.render(<Harness onController={(c) => (ctrl2 = c)} />)
    })

    expect(ctrl2.running).toBe(true)
    expect(ctrl2.phase).toBe('focus')
    expect(ctrl2.getSecondsLeft()).toBe(19 * 60)

    await act(async () => {
      root2.unmount()
    })
  })

  it('defers break until current review card is completed and logs recap stats', async () => {
    const recordSpy = vi
      .spyOn(pomoRepo, 'recordPomodoroSession')
      .mockResolvedValue({
        id: 'pomo-log-1',
        targetRemId: 'doc-1',
        durationSec: 60,
        cardsReviewed: 2,
        completedAt: Date.now(),
      })

    let ctrl!: PomodoroController
    const root = createRoot(container)
    const logs: ReviewLog[] = []

    await act(async () => {
      root.render(<Harness reviewLogs={logs} onController={(c) => (ctrl = c)} />)
    })

    act(() => {
      ctrl.applyPreset(1, 5, 15)
      ctrl.setReviewCardActive(true)
      ctrl.toggleRun()
    })

    const startTime = Date.now()
    logs.push(makeReviewLog(startTime + 10_000, 3))
    logs.push(makeReviewLog(startTime + 20_000, 1))

    await act(async () => {
      root.render(<Harness reviewLogs={[...logs]} onController={(c) => (ctrl = c)} />)
    })

    // Reach 00:00 while card is active
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })

    expect(ctrl.running).toBe(false)
    expect(ctrl.breakDeferred).toBe(true)
    expect(ctrl.overlayMode).toBeNull()
    expect(recordSpy).not.toHaveBeenCalled()

    // Rate the card -> notifyCardCompleted triggers break screen & logs session
    await act(async () => {
      ctrl.notifyCardCompleted()
      await Promise.resolve()
    })

    expect(recordSpy).toHaveBeenCalledWith({
      targetRemId: 'doc-1',
      durationSec: 60,
      cardsReviewed: 2,
    })
    expect(ctrl.breakDeferred).toBe(false)
    expect(ctrl.phase).toBe('short_break')
    expect(ctrl.overlayMode).toBe('break')
    expect(ctrl.completedFocusCount).toBe(1)
    expect(ctrl.lastSummary).toMatchObject({
      durationSec: 60,
      cardsReviewed: 2,
      recalledCount: 1,
      accuracyPercent: 50,
      nextBreakPhase: 'short_break',
      cyclePosition: 1,
    })

    await act(async () => {
      root.unmount()
    })
  })

  it('extends focus from break screen and updates the existing PomodoroLog without double-counting', async () => {
    const recordSpy = vi
      .spyOn(pomoRepo, 'recordPomodoroSession')
      .mockResolvedValue({
        id: 'pomo-log-ext',
        targetRemId: 'doc-1',
        durationSec: 60,
        cardsReviewed: 0,
        completedAt: Date.now(),
      })
    const updateSpy = vi
      .spyOn(pomoRepo, 'updatePomodoroSession')
      .mockResolvedValue(undefined)

    let ctrl!: PomodoroController
    const root = createRoot(container)
    await act(async () => {
      root.render(<Harness onController={(c) => (ctrl = c)} />)
    })

    act(() => {
      ctrl.applyPreset(1, 5, 15)
      ctrl.toggleRun()
    })

    await act(async () => {
      vi.advanceTimersByTime(60_000)
      await Promise.resolve()
    })

    expect(recordSpy).toHaveBeenCalledTimes(1)
    expect(ctrl.completedFocusCount).toBe(1)
    expect(ctrl.overlayMode).toBe('break')

    act(() => {
      ctrl.extendFocusFromBreak(5)
    })

    expect(ctrl.phase).toBe('focus')
    expect(ctrl.running).toBe(true)
    expect(ctrl.overlayMode).toBeNull()
    expect(ctrl.getSecondsLeft()).toBe(5 * 60)

    await act(async () => {
      vi.advanceTimersByTime(5 * 60_000)
      await Promise.resolve()
    })

    expect(recordSpy).toHaveBeenCalledTimes(1)
    expect(updateSpy).toHaveBeenCalledTimes(1)
    expect(updateSpy).toHaveBeenCalledWith(
      'pomo-log-ext',
      expect.objectContaining({
        durationSec: 60 + 5 * 60,
        cardsReviewed: 0,
      }),
    )
    expect(ctrl.completedFocusCount).toBe(1)
    expect(ctrl.overlayMode).toBe('break')

    await act(async () => {
      root.unmount()
    })
  })

  it('triggers long_break on the configured longBreakInterval and skips cleanly without logging', async () => {
    const recordSpy = vi
      .spyOn(pomoRepo, 'recordPomodoroSession')
      .mockResolvedValue({
        id: 'pomo-long',
        targetRemId: 'doc-1',
        durationSec: 60,
        cardsReviewed: 0,
        completedAt: Date.now(),
      })

    let ctrl!: PomodoroController
    const root = createRoot(container)
    await act(async () => {
      root.render(<Harness onController={(c) => (ctrl = c)} />)
    })

    act(() => {
      ctrl.applyPreset(1, 2, 10)
      ctrl.updateField('longBreakInterval', 2)
      ctrl.toggleRun()
    })

    // Finish session 1 -> short break
    await act(async () => {
      vi.advanceTimersByTime(60_000)
      await Promise.resolve()
    })
    expect(ctrl.phase).toBe('short_break')
    expect(ctrl.completedFocusCount).toBe(1)

    // Skip short break -> focus
    act(() => {
      ctrl.skipPhase(true)
    })
    expect(ctrl.phase).toBe('focus')
    expect(ctrl.running).toBe(true)

    // Finish session 2 -> long break
    await act(async () => {
      vi.advanceTimersByTime(60_000)
      await Promise.resolve()
    })
    expect(ctrl.phase).toBe('long_break')
    expect(ctrl.completedFocusCount).toBe(2)
    expect(recordSpy).toHaveBeenCalledTimes(2)

    // Skipping focus should NOT record a session
    act(() => {
      ctrl.skipPhase(false) // break -> focus
    })
    act(() => {
      ctrl.skipPhase(false) // focus -> break
    })
    expect(recordSpy).toHaveBeenCalledTimes(2)

    await act(async () => {
      root.unmount()
    })
  })

  it('auto-starts focus when entering review queue if autoStartOnReview is enabled and timer is idle', async () => {
    let ctrl!: PomodoroController
    const root = createRoot(container)
    await act(async () => {
      root.render(<Harness onController={(c) => (ctrl = c)} />)
    })

    act(() => {
      ctrl.setAutoStartOnReview(true)
    })
    act(() => {
      ctrl.notifyReviewSessionEntered()
    })
    expect(ctrl.running).toBe(true)
    expect(ctrl.phase).toBe('focus')

    // Should not override an active break
    act(() => {
      ctrl.switchPhase('short_break')
    })
    act(() => {
      ctrl.notifyReviewSessionEntered()
    })
    expect(ctrl.running).toBe(false)
    expect(ctrl.phase).toBe('short_break')

    await act(async () => {
      root.unmount()
    })
  })
})
