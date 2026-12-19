// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAppSettings } from '@/lib/settingsStore'
import type { Rem } from '@/types/domain'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/lib/ai/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/config')>()
  return {
    ...actual,
    useIsAiConfigured: () => true,
    useAiConfig: () => ({
      ...actual.DEFAULT_AI_CONFIG,
      enabled: true,
      apiKey: 'test-key',
    }),
  }
})

vi.mock('@/components/editor/NotionDocumentEditor', () => ({
  NotionDocumentEditor: () => <div data-testid="mock-notion-editor" />,
}))

vi.mock('@/components/TutorDrawer', () => ({
  TutorDrawer: ({ open }: { open: boolean }) =>
    open ? <div data-testid="mock-tutor-drawer" /> : null,
}))

vi.mock('@/components/AiCardPreviewModal', () => ({
  AiCardPreviewModal: ({ open }: { open: boolean }) =>
    open ? <div data-testid="mock-ai-card-gen" /> : null,
}))

const { DocumentEditor } = await import('@/components/DocumentEditor')

function makeRem(overrides: Partial<Rem> & { id: string }): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    type: 'document',
    content: 'Untitled',
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 1000,
    updatedHlc: '1000-0000-node',
    deletedAt: null,
    ...overrides,
  }
}

describe('DocumentEditor header mobile AI menu and desktop parity', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('opens mobile AI tools menu, triggers Ask AI / Generate / Teach-Back, and closes on Escape or More menu', async () => {
    const onStartTeachBack = vi.fn()
    const folder = makeRem({ id: 'folder-1', type: 'folder', content: 'Angielski' })
    const doc = makeRem({
      id: 'doc-1',
      parentId: 'folder-1',
      type: 'document',
      content: 'M5',
    })

    await act(async () => {
      root.render(
        <DocumentEditor
          allRems={[folder, doc]}
          allCards={[]}
          examPlans={[]}
          reviewLogs={[]}
          settings={loadAppSettings()}
          activeRemId="doc-1"
          onSelectRem={vi.fn()}
          onStudyScope={vi.fn()}
          onStudyExamPlan={vi.fn()}
          onStartTeachBack={onStartTeachBack}
          onOpenExam={vi.fn()}
        />,
      )
    })

    // Desktop separate AI buttons are collapsed into the unified AI dropdown
    expect(
      container.querySelector('[data-testid="doc-ask-ai-btn"]'),
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="doc-generate-cards-btn"]'),
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="doc-teach-back-btn"]'),
    ).toBeNull()

    const aiMenuBtn = container.querySelector(
      '[data-testid="doc-ai-menu-btn"]',
    ) as HTMLButtonElement | null
    expect(aiMenuBtn).not.toBeNull()
    expect(aiMenuBtn?.getAttribute('aria-expanded')).toBe('false')

    // Open unified AI tools menu
    await act(async () => {
      aiMenuBtn!.click()
    })
    expect(aiMenuBtn?.getAttribute('aria-expanded')).toBe('true')

    const aiMenu = document.body.querySelector(
      '[data-testid="doc-ai-menu"]',
    ) as HTMLElement | null
    expect(aiMenu).not.toBeNull()
    expect(
      aiMenu?.querySelector('[data-testid="doc-ai-menu-ask"]'),
    ).not.toBeNull()
    expect(
      aiMenu?.querySelector('[data-testid="doc-ai-menu-generate"]'),
    ).not.toBeNull()
    expect(
      aiMenu?.querySelector('[data-testid="doc-ai-menu-teach-back"]'),
    ).not.toBeNull()

    // Click Ask AI item -> opens TutorDrawer & closes AI menu
    await act(async () => {
      ;(
        aiMenu!.querySelector(
          '[data-testid="doc-ai-menu-ask"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="mock-tutor-drawer"]'),
    ).not.toBeNull()

    // Reopen AI menu & click Generate flashcards -> opens AiCardPreviewModal & closes AI menu
    await act(async () => {
      aiMenuBtn!.click()
    })
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="doc-ai-menu-generate"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="mock-ai-card-gen"]'),
    ).not.toBeNull()

    // Reopen AI menu & click Feynman Teach-Back -> calls onStartTeachBack & closes AI menu
    await act(async () => {
      aiMenuBtn!.click()
    })
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="doc-ai-menu-teach-back"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(onStartTeachBack).toHaveBeenCalledTimes(1)
    expect(onStartTeachBack).toHaveBeenCalledWith({
      kind: 'document',
      remId: 'doc-1',
    })
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).toBeNull()

    // Escape closes AI menu
    await act(async () => {
      aiMenuBtn!.click()
    })
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).not.toBeNull()
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).toBeNull()

    // Opening More menu closes AI menu, and vice versa
    const moreMenuBtn = container.querySelector(
      '[data-testid="doc-more-menu-btn"]',
    ) as HTMLButtonElement
    await act(async () => {
      aiMenuBtn!.click()
    })
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).not.toBeNull()

    await act(async () => {
      moreMenuBtn.click()
    })
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).toBeNull()
    expect(
      document.body.querySelector('[data-testid="doc-more-menu"]'),
    ).not.toBeNull()

    await act(async () => {
      aiMenuBtn!.click()
    })
    expect(
      document.body.querySelector('[data-testid="doc-more-menu"]'),
    ).toBeNull()
    expect(
      document.body.querySelector('[data-testid="doc-ai-menu"]'),
    ).not.toBeNull()

    // Find in note button in the header toggles the find bar
    const findBtn = container.querySelector(
      '[data-testid="doc-find-toggle"]',
    ) as HTMLButtonElement | null
    expect(findBtn).not.toBeNull()
    await act(async () => {
      findBtn!.click()
    })
    expect(
      container.querySelector('input[aria-label="Find in note"]'),
    ).not.toBeNull()
  })
})
