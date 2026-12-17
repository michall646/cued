// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReviewView } from '@/components/ReviewView'
import * as cardRepository from '@/db/cardRepository'
import { DEFAULT_SETTINGS, type AppSettings } from '@/lib/settingsStore'
import type { Card, Rem } from '@/types/domain'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true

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

function makeCard(
  id: string,
  remId: string,
  prompt: string,
  answer: string,
  overrides: Partial<Card> = {},
): Card {
  return {
    id,
    remId,
    cardType: 'multiline',
    direction: 'forward',
    clozeIndex: null,
    prompt,
    answer,
    fsrsState: 'review',
    stability: 4,
    difficulty: 5,
    elapsedDays: 1,
    scheduledDays: 4,
    reps: 2,
    lapses: 0,
    dueAt: 0,
    lastReviewedAt: null,
    suspended: false,
    updatedHlc: '000000001-t',
    deletedAt: null,
    ...overrides,
  }
}

describe('ReviewView multiline missed-item workflow', () => {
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
    vi.unstubAllGlobals()
  })

  it('reveals multiline cards all at once, lets users mark missed items after reveal, and persists missedItemIds', async () => {
    const settings: AppSettings = { ...DEFAULT_SETTINGS }
    const items = [
      { remId: 'c1', text: 'Vitamin A', depth: 0 },
      { remId: 'c2', text: 'Vitamin D', depth: 0 },
      { remId: 'c3', text: 'Vitamin K', depth: 0 },
    ]
    const rems: Rem[] = [
      makeRem({ id: 'doc-1', type: 'document', content: 'Nutrition' }),
      makeRem({
        id: 'b1',
        parentId: 'doc-1',
        content: 'Fat-soluble vitamins :::',
      }),
    ]
    const card = makeCard(
      'card-1',
      'b1',
      'Fat-soluble vitamins',
      'Vitamin A\nVitamin D\nVitamin K',
      { items },
    )

    const recordSpy = vi
      .spyOn(cardRepository, 'recordCardReview')
      .mockResolvedValue({
        updatedCard: card,
        reviewLogId: 'log-1',
        becameLeech: false,
      })

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <ReviewView
          allRems={rems}
          allCards={[card]}
          reviewLogs={[]}
          activeExamPlans={[]}
          settings={settings}
          scopeRemId={null}
          onExit={vi.fn()}
        />,
      )
    })

    // Multiline card does NOT use "Reveal Step" and has no clickable checkboxes pre-reveal
    expect(container.textContent).not.toContain('Reveal Step')
    expect(container.querySelectorAll('[data-check-item]')).toHaveLength(0)

    const showAnswerBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Show Answer'),
    ) as HTMLButtonElement
    expect(showAnswerBtn).toBeDefined()

    await act(async () => {
      showAnswerBtn.click()
    })

    expect(container.textContent).toContain('Vitamin A')
    expect(container.textContent).toContain('Vitamin D')
    expect(container.textContent).toContain('Vitamin K')
    expect(container.textContent).toContain('Tap any item you missed')

    // Mark Vitamin K as missed
    const checkK = container.querySelector(
      '[data-check-item="c3"]',
    ) as HTMLButtonElement
    await act(async () => {
      checkK.click()
    })
    expect(checkK.getAttribute('data-missed-item')).toBe('true')
    expect(container.textContent).toContain('1 missed')

    // Suggests Hard since 1 of 3 items was missed (< 50%)
    const hardBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Hard'),
    ) as HTMLButtonElement
    expect(hardBtn.textContent).toContain('Suggested')

    await act(async () => {
      hardBtn.click()
    })

    expect(recordSpy).toHaveBeenCalledTimes(1)
    expect(recordSpy.mock.calls[0]?.[7]).toMatchObject({
      missedItemIds: ['c3'],
    })

    await act(async () => {
      root.unmount()
    })
  })

  it('defaults to Missed-only focus mode on repeat review and lets user toggle back to All items', async () => {
    const settings: AppSettings = { ...DEFAULT_SETTINGS }
    const items = [
      { remId: 'c1', text: 'Vitamin A', depth: 0 },
      { remId: 'c2', text: 'Vitamin D', depth: 0 },
      { remId: 'c3', text: 'Vitamin K', depth: 0 },
    ]
    const rems: Rem[] = [
      makeRem({ id: 'doc-1', type: 'document', content: 'Nutrition' }),
      makeRem({
        id: 'b1',
        parentId: 'doc-1',
        content: 'Fat-soluble vitamins :::',
      }),
    ]
    const card = makeCard(
      'card-2',
      'b1',
      'Fat-soluble vitamins',
      'Vitamin A\nVitamin D\nVitamin K',
      { items, missedItemIds: ['c3'] },
    )

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <ReviewView
          allRems={rems}
          allCards={[card]}
          reviewLogs={[]}
          activeExamPlans={[]}
          settings={settings}
          scopeRemId={null}
          onExit={vi.fn()}
        />,
      )
    })

    const focusToggle = container.querySelector(
      '[data-testid="review-missed-focus-toggle"]',
    ) as HTMLButtonElement | null
    expect(focusToggle?.textContent).toContain('Focus: 1 missed')

    // Previously recalled items are visible context; previously missed item stays hidden
    expect(container.textContent).toContain('Vitamin A')
    expect(container.textContent).toContain('Vitamin D')
    expect(container.textContent).not.toContain('Vitamin K')
    expect(container.querySelectorAll('[data-context-item]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-hidden-item]')).toHaveLength(1)

    // Toggle to All 3 items
    await act(async () => {
      focusToggle!.click()
    })
    expect(focusToggle?.textContent).toContain('All 3 items')
    expect(container.querySelectorAll('[data-hidden-item]')).toHaveLength(3)
    expect(container.textContent).not.toContain('Vitamin A')

    await act(async () => {
      root.unmount()
    })
  })
})
