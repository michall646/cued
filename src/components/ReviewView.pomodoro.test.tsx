// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReviewView } from '@/components/ReviewView'
import * as cardRepository from '@/db/cardRepository'
import { DEFAULT_SETTINGS } from '@/lib/settingsStore'
import type { PomodoroController } from '@/lib/usePomodoro'
import type { Card, Rem } from '@/types/domain'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/db/remRepository', () => ({
  createRem: vi.fn(),
  updateRemContent: vi.fn().mockResolvedValue(undefined),
  updateTableCellValue: vi.fn().mockResolvedValue(undefined),
  applyCardDoctorProposal: vi
    .fn()
    .mockResolvedValue({ createdRems: [], updatedRemId: null }),
}))

vi.mock('@/db/useLiveQuery', () => ({
  useLiveQuery: (_querier: unknown, _deps: unknown[], initial: unknown) =>
    initial,
}))

function makeRem(overrides: Partial<Rem> & { id: string }): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    type: 'bullet',
    content: '',
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 0,
    updatedHlc: '000000001-t',
    deletedAt: null,
    ...overrides,
  }
}

function makeBasicCard(
  id: string,
  remId: string,
  prompt: string,
  answer: string,
): Card {
  return {
    id,
    remId,
    cardType: 'basic',
    direction: 'forward',
    clozeIndex: null,
    prompt,
    answer,
    fsrsState: 'new',
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    dueAt: 0,
    lastReviewedAt: null,
    suspended: false,
    updatedHlc: '000000001-t',
    deletedAt: null,
  }
}

function createMockPomodoro(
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
    phase: 'focus',
    running: false,
    phaseTotalSec: 1500,
    completedFocusCount: 0,
    breakDeferred: false,
    overlayMode: null,
    lastSummary: null,
    todayStats: { sessions: 0, minutes: 0 },
    subscribeClock: () => () => {},
    getSecondsLeft: () => 1500,
    durationForPhase: () => 1500,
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

describe('ReviewView Pomodoro v2 integration', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
    Element.prototype.scrollIntoView = vi.fn()
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
    container.remove()
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('shows Pomodoro trigger in ReviewView even when idle and opens popover without exiting review on Escape', () => {
    const rems: Rem[] = [
      makeRem({ id: 'doc-1', type: 'document', content: 'Bio' }),
      makeRem({
        id: 'b-1',
        parentId: 'doc-1',
        content: 'Mitochondria >> powerhouse',
      }),
    ]
    const cards: Card[] = [
      makeBasicCard('c-1', 'b-1', 'Mitochondria', 'powerhouse'),
    ]
    const pomodoro = createMockPomodoro()
    const onExit = vi.fn()

    const root = createRoot(container)
    act(() => {
      root.render(
        <ReviewView
          allRems={rems}
          allCards={cards}
          reviewLogs={[]}
          activeExamPlans={[]}
          settings={DEFAULT_SETTINGS}
          scopeRemId="doc-1"
          pomodoro={pomodoro}
          onExit={onExit}
        />,
      )
    })

    expect(pomodoro.setReviewCardActive).toHaveBeenCalledWith(true)
    expect(pomodoro.notifyReviewSessionEntered).toHaveBeenCalledTimes(1)

    const trigger = container.querySelector(
      '[data-testid="review-pomo-trigger"]',
    ) as HTMLButtonElement
    expect(trigger).toBeTruthy()

    act(() => {
      trigger.click()
    })

    const popover = document.body.querySelector(
      '[data-testid="pomodoro-popover"]',
    ) as HTMLElement
    expect(popover).toBeTruthy()
    expect(popover.textContent).toContain('Pomodoro Timer')

    // Escape closes popover and does NOT exit ReviewView
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(
      document.body.querySelector('[data-testid="pomodoro-popover"]'),
    ).toBeNull()
    expect(onExit).not.toHaveBeenCalled()

    act(() => {
      root.unmount()
    })
  })

  it('suppresses review keyboard shortcuts while break overlay is open', () => {
    const rems: Rem[] = [
      makeRem({ id: 'doc-1', type: 'document', content: 'Bio' }),
      makeRem({
        id: 'b-1',
        parentId: 'doc-1',
        content: 'Mitochondria >> powerhouse',
      }),
    ]
    const cards: Card[] = [
      makeBasicCard('c-1', 'b-1', 'Mitochondria', 'powerhouse'),
    ]
    const pomodoro = createMockPomodoro({ overlayMode: 'break' })
    const onExit = vi.fn()

    const root = createRoot(container)
    act(() => {
      root.render(
        <ReviewView
          allRems={rems}
          allCards={cards}
          reviewLogs={[]}
          activeExamPlans={[]}
          settings={DEFAULT_SETTINGS}
          scopeRemId="doc-1"
          pomodoro={pomodoro}
          onExit={onExit}
        />,
      )
    })

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })

    expect(onExit).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Show Answer')

    act(() => {
      root.unmount()
    })
  })

  it('calls notifyCardCompleted after rating a card when break is deferred', async () => {
    const rems: Rem[] = [
      makeRem({ id: 'doc-1', type: 'document', content: 'Bio' }),
      makeRem({
        id: 'b-1',
        parentId: 'doc-1',
        content: 'Mitochondria >> powerhouse',
      }),
    ]
    const cards: Card[] = [
      makeBasicCard('c-1', 'b-1', 'Mitochondria', 'powerhouse'),
    ]
    const pomodoro = createMockPomodoro({ breakDeferred: true })

    vi.spyOn(cardRepository, 'recordCardReview').mockResolvedValue({
      updatedCard: { ...cards[0], reps: 1, dueAt: Date.now() + 86_400_000 },
      reviewLogId: 'rl-1',
      becameLeech: false,
    })

    const root = createRoot(container)
    act(() => {
      root.render(
        <ReviewView
          allRems={rems}
          allCards={cards}
          reviewLogs={[]}
          activeExamPlans={[]}
          settings={DEFAULT_SETTINGS}
          scopeRemId="doc-1"
          pomodoro={pomodoro}
          onExit={vi.fn()}
        />,
      )
    })

    expect(
      container.querySelector('[data-testid="review-pomo-break-ready"]'),
    ).toBeTruthy()

    const showBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Show Answer'),
    ) as HTMLButtonElement
    act(() => {
      showBtn.click()
    })

    const goodBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Good'),
    ) as HTMLButtonElement
    await act(async () => {
      goodBtn.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(pomodoro.notifyCardCompleted).toHaveBeenCalledTimes(1)

    await act(async () => {
      root.unmount()
    })
  })
})
