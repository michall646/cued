// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReviewView } from '@/components/ReviewView'
import * as cardRepository from '@/db/cardRepository'
import { DEFAULT_SETTINGS, type AppSettings } from '@/lib/settingsStore'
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
    ...overrides,
  }
}

describe('ReviewView Phase 3 features', () => {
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

  it('renders Extra Card Detail after reveal and masks Context Peek pre-reveal', async () => {
    const rems: Rem[] = [
      makeRem({ id: 'doc-1', type: 'document', content: 'Pharmacology' }),
      makeRem({ id: 'b0', parentId: 'doc-1', orderKey: 'a0', content: 'Intro note' }),
      makeRem({
        id: 'b1',
        parentId: 'doc-1',
        orderKey: 'a1',
        content: 'Gentamicin :: Aminoglycoside antibiotic',
      }),
      makeRem({
        id: 'b1-extra',
        parentId: 'b1',
        orderKey: 'a0',
        content: 'Mnemonic: Mean Gnats',
      }),
      makeRem({ id: 'b2', parentId: 'doc-1', orderKey: 'a2', content: 'Follow-up note' }),
    ]
    const cards = [
      makeCard('c1', 'b1', 'Gentamicin', 'Aminoglycoside antibiotic'),
    ]

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <ReviewView
          allRems={rems}
          allCards={cards}
          reviewLogs={[]}
          activeExamPlans={[]}
          settings={DEFAULT_SETTINGS}
          scopeRemId="doc-1"
          onExit={vi.fn()}
        />,
      )
    })

    // Extra detail hidden before reveal
    expect(container.querySelector('[data-testid="review-extra-detail"]')).toBeNull()

    // Toggle Context Peek before reveal -> must mask answer!
    const peekBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="review-context-peek-btn"]',
    )!
    await act(async () => {
      peekBtn.click()
    })
    const peekBox = container.querySelector('[data-testid="review-context-peek"]')!
    expect(peekBox.textContent).toContain('Intro note')
    expect(peekBox.textContent).toContain('Follow-up note')
    expect(peekBox.textContent).not.toContain('Aminoglycoside antibiotic')

    // Reveal answer -> Context Peek reveals full bullet and Extra Card Detail renders
    const showBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Show Answer'),
    )!
    await act(async () => {
      showBtn.click()
    })

    const extraDetail = container.querySelector('[data-testid="review-extra-detail"]')!
    expect(extraDetail.textContent).toContain('Mnemonic: Mean Gnats')
    expect(
      container.querySelector('[data-testid="review-context-peek"]')!.textContent,
    ).toContain('Aminoglycoside antibiotic')

    await act(async () => {
      root.unmount()
    })
  })

  it('supports Flag toggle, Skip to end of session, and Voice input mic in AI Judge', async () => {
    const flagSpy = vi
      .spyOn(cardRepository, 'setCardsFlaggedByIds')
      .mockResolvedValue(undefined)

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
    }
    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition)

    localStorage.setItem(
      'opencard-ai-config-v1',
      JSON.stringify({
        enabled: true,
        provider: 'openai',
        apiKey: 'sk-test-1234',
        model: 'gpt-4o-mini',
        baseUrl: '',
      }),
    )

    const rems: Rem[] = [
      makeRem({ id: 'doc-1', type: 'document', content: 'Deck' }),
      makeRem({ id: 'b1', parentId: 'doc-1', orderKey: 'a0', content: 'First :: One' }),
      makeRem({ id: 'b2', parentId: 'doc-1', orderKey: 'a1', content: 'Second :: Two' }),
    ]
    const cards = [
      makeCard('c1', 'b1', 'First', 'One', { flagged: true, flagNote: 'Fix typo' }),
      makeCard('c2', 'b2', 'Second', 'Two'),
    ]
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      scheduler: { ...DEFAULT_SETTINGS.scheduler, reviewOrder: 'document_order' },
    }

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <ReviewView
          allRems={rems}
          allCards={cards}
          reviewLogs={[]}
          activeExamPlans={[]}
          settings={settings}
          scopeRemId="doc-1"
          onExit={vi.fn()}
        />,
      )
    })

    expect(container.textContent).toContain('First')
    const flagInput = container.querySelector<HTMLInputElement>(
      '[data-testid="review-flag-note-input"]',
    )!
    expect(flagInput.value).toBe('Fix typo')

    const flagBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="review-flag-btn"]',
    )!
    await act(async () => {
      flagBtn.click()
    })
    expect(flagSpy).toHaveBeenCalledWith(['c1'], false)

    // Open AI Judge mode and verify voice input button is enabled
    const aiJudgeBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="review-ai-judge-toggle"]',
    )!
    await act(async () => {
      aiJudgeBtn.click()
    })
    const voiceBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="review-voice-input-btn"]',
    )!
    expect(voiceBtn.disabled).toBe(false)

    // Skip moves First to end and shows Second
    const skipBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="review-skip-btn"]',
    )!
    await act(async () => {
      skipBtn.click()
    })
    expect(container.textContent).toContain('Second')

    await act(async () => {
      root.unmount()
    })
  })

  it('pauses card elapsed timer while document is hidden', async () => {
    vi.useFakeTimers()
    const origVisibilityDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    const setVisibility = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }

    const recordSpy = vi
      .spyOn(cardRepository, 'recordCardReview')
      .mockImplementation(async (card) => ({
        updatedCard: { ...card, reps: card.reps + 1, dueAt: Date.now() + 86_400_000 },
        reviewLogId: 'log-1',
        becameLeech: false,
      }))

    const root = createRoot(container)
    try {
      vi.setSystemTime(new Date('2026-06-10T10:00:00Z'))
      setVisibility('visible')

      const rems: Rem[] = [
        makeRem({ id: 'doc-1', type: 'document', content: 'Deck' }),
        makeRem({ id: 'b1', parentId: 'doc-1', orderKey: 'a0', content: 'Q :: A' }),
      ]
      const cards = [makeCard('c1', 'b1', 'Question', 'Answer')]

      await act(async () => {
        root.render(
          <ReviewView
            allRems={rems}
            allCards={cards}
            reviewLogs={[]}
            activeExamPlans={[]}
            settings={DEFAULT_SETTINGS}
            scopeRemId="doc-1"
            onExit={vi.fn()}
          />,
        )
      })

      // Visible for 5s
      await act(async () => {
        vi.advanceTimersByTime(5_000)
      })

      // Hide tab for 12 hours
      await act(async () => {
        setVisibility('hidden')
        vi.advanceTimersByTime(12 * 60 * 60 * 1000)
      })

      // Return and spend 4s more
      await act(async () => {
        setVisibility('visible')
        vi.advanceTimersByTime(4_000)
      })

      const showBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Show Answer'),
      )!
      await act(async () => {
        showBtn.click()
      })

      const goodBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Good'),
      )!
      await act(async () => {
        goodBtn.click()
        await Promise.resolve()
      })

      expect(recordSpy).toHaveBeenCalledTimes(1)
      const recordedElapsedMs = recordSpy.mock.calls[0][2]
      expect(recordedElapsedMs).toBeGreaterThanOrEqual(8_500)
      expect(recordedElapsedMs).toBeLessThanOrEqual(10_000)
    } finally {
      await act(async () => {
        root.unmount()
      })
      if (origVisibilityDesc) {
        Object.defineProperty(document, 'visibilityState', origVisibilityDesc)
      } else {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'visible',
        })
      }
      vi.useRealTimers()
    }
  })
})
