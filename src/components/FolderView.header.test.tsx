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

const { FolderView } = await import('@/components/FolderView')

function makeFolder(id = 'folder-1', content = 'Biology'): Rem {
  return {
    id,
    parentId: null,
    orderKey: 'a0',
    type: 'folder',
    content,
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 1000,
    updatedHlc: '1000-0000-node',
    deletedAt: null,
  }
}

describe('FolderView streamlined header', () => {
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

  it('collapses create actions into + New dropdown and moves Teach-Back & Settings into More menu', async () => {
    const folder = makeFolder()
    const onOpenTemplateModal = vi.fn()
    const onStartTeachBack = vi.fn()
    const onOpenRemSettings = vi.fn()

    await act(async () => {
      root.render(
        <FolderView
          folder={folder}
          allRems={[folder]}
          allCards={[]}
          examPlans={[]}
          reviewLogs={[]}
          settings={loadAppSettings()}
          onSelectRem={vi.fn()}
          onStudyScope={vi.fn()}
          onStudyExamPlan={vi.fn()}
          onStartTeachBack={onStartTeachBack}
          onOpenExam={vi.fn()}
          onOpenRemSettings={onOpenRemSettings}
          onOpenTemplateModal={onOpenTemplateModal}
        />,
      )
    })

    // Bulky individual buttons are gone from the top bar
    expect(
      container.querySelector('[data-testid="folder-teach-back-btn"]'),
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="folder-settings-btn"]'),
    ).toBeNull()

    const newBtn = container.querySelector(
      '[data-testid="folder-new-menu-btn"]',
    ) as HTMLButtonElement | null
    expect(newBtn).not.toBeNull()

    await act(async () => {
      newBtn!.click()
    })

    const newMenu = document.body.querySelector('[data-testid="folder-new-menu"]')
    expect(newMenu).not.toBeNull()
    expect(
      newMenu?.querySelector('[data-testid="folder-new-doc-item"]'),
    ).not.toBeNull()
    expect(
      newMenu?.querySelector('[data-testid="folder-new-folder-item"]'),
    ).not.toBeNull()

    const fromTemplateBtn = newMenu?.querySelector(
      '[data-testid="folder-new-template-item"]',
    ) as HTMLButtonElement | null
    expect(fromTemplateBtn).not.toBeNull()

    await act(async () => {
      fromTemplateBtn!.click()
    })
    expect(onOpenTemplateModal).toHaveBeenCalledWith('folder-1')
    expect(
      document.body.querySelector('[data-testid="folder-new-menu"]'),
    ).toBeNull()

    // More menu holds Feynman Teach-Back & Folder Settings
    const moreBtn = container.querySelector(
      '[data-testid="folder-more-menu-btn"]',
    ) as HTMLButtonElement
    await act(async () => {
      moreBtn.click()
    })
    const moreMenu = document.body.querySelector('[data-testid="folder-more-menu"]')
    expect(moreMenu).not.toBeNull()

    const teachBackItem = moreMenu?.querySelector(
      '[data-testid="folder-menu-teach-back"]',
    ) as HTMLButtonElement | null
    expect(teachBackItem).not.toBeNull()
    await act(async () => {
      teachBackItem!.click()
    })
    expect(onStartTeachBack).toHaveBeenCalledWith({
      kind: 'folder',
      remId: 'folder-1',
    })
  })
})
