// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true

const updateRemSettingsMock = vi.fn().mockResolvedValue(undefined)
const setRemDeckDisabledMock = vi.fn().mockResolvedValue(undefined)

vi.mock('@/db/remRepository', () => ({
  updateRemSettings: (...args: unknown[]) => updateRemSettingsMock(...args),
  setRemDeckDisabled: (...args: unknown[]) => setRemDeckDisabledMock(...args),
}))

import { RemSettingsModal } from '@/components/RemSettingsModal'
import { DEFAULT_AI_CONFIG } from '@/lib/ai/config'
import { DEFAULT_SETTINGS } from '@/lib/settingsStore'
import type { Rem } from '@/types/domain'

function makeRem(overrides: Partial<Rem> & { id: string }): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    type: 'document',
    content: overrides.id,
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 1000,
    updatedHlc: '000000001-0000',
    deletedAt: null,
    ...overrides,
  }
}

function selectThemedOption(
  rootEl: HTMLElement,
  ariaLabel: string,
  value: string,
) {
  const trigger = rootEl.querySelector(
    `button[role="combobox"][aria-label="${ariaLabel}"]`,
  ) as HTMLButtonElement | null
  expect(trigger).not.toBeNull()
  act(() => {
    trigger!.click()
  })
  const option = document.querySelector(
    `[role="option"][data-option-value="${value}"]`,
  ) as HTMLButtonElement | null
  expect(option).not.toBeNull()
  act(() => {
    option!.click()
  })
}

function setTextareaValue(el: HTMLTextAreaElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )
  descriptor?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('RemSettingsModal', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    vi.clearAllMocks()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
    document.body.innerHTML = ''
  })

  it('switches tabs, configures AI language and custom instructions on a folder, and saves', async () => {
    const englishFolder = makeRem({
      id: 'english-folder',
      type: 'folder',
      content: 'English',
    })
    const onClose = vi.fn()
    const root = createRoot(container)

    act(() => {
      root.render(
        <RemSettingsModal
          open
          rem={englishFolder}
          allRems={[englishFolder]}
          settings={{ ...DEFAULT_SETTINGS, language: 'pl' }}
          aiConfig={{ ...DEFAULT_AI_CONFIG, enabled: true, responseLanguage: 'pl' }}
          onClose={onClose}
        />,
      )
    })

    const modal = document.querySelector(
      '[data-testid="rem-settings-modal"]',
    ) as HTMLElement
    expect(modal).not.toBeNull()
    expect(modal.textContent).toContain('Folder Settings')

    // Switch to AI tab
    const aiTab = Array.from(modal.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('AI'),
    ) as HTMLButtonElement
    expect(aiTab).toBeDefined()
    act(() => {
      aiTab.click()
    })

    selectThemedOption(modal, 'AI Response Language', 'en')

    const instructionsInput = modal.querySelector(
      '#rem-ai-instructions',
    ) as HTMLTextAreaElement
    expect(instructionsInput).not.toBeNull()
    act(() => {
      setTextareaValue(instructionsInput, 'Answer with natural UK idioms.')
    })

    expect(modal.textContent).toContain('Custom')

    const saveBtn = Array.from(modal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save Settings'),
    ) as HTMLButtonElement
    await act(async () => {
      saveBtn.click()
    })

    expect(updateRemSettingsMock).toHaveBeenCalledTimes(1)
    expect(updateRemSettingsMock).toHaveBeenCalledWith('english-folder', {
      ai: {
        responseLanguage: 'en',
        customInstructions: 'Answer with natural UK idioms.',
      },
    })
    expect(setRemDeckDisabledMock).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)

    act(() => {
      root.unmount()
    })
  })

  it('displays inherited ancestor provenance and supports individual and full reset', async () => {
    const englishFolder = makeRem({
      id: 'english-folder',
      type: 'folder',
      content: 'English',
      settings: {
        ai: {
          responseLanguage: 'en',
          customInstructions: 'Use British spelling.',
        },
        scheduler: {
          reviewOrder: 'document_order',
        },
      },
    })
    const verbsDoc = makeRem({
      id: 'verbs-doc',
      parentId: 'english-folder',
      type: 'document',
      content: 'Irregular Verbs',
      settings: {
        ai: {
          tutorStyle: 'concise',
        },
        scheduler: {
          requestRetention: 0.95,
        },
      },
    })

    const onClose = vi.fn()
    const root = createRoot(container)

    act(() => {
      root.render(
        <RemSettingsModal
          open
          rem={verbsDoc}
          allRems={[englishFolder, verbsDoc]}
          settings={{ ...DEFAULT_SETTINGS, language: 'pl' }}
          aiConfig={{ ...DEFAULT_AI_CONFIG, enabled: true, responseLanguage: 'pl' }}
          onClose={onClose}
        />,
      )
    })

    const modal = document.querySelector(
      '[data-testid="rem-settings-modal"]',
    ) as HTMLElement
    expect(modal.textContent).toContain('Deck Settings')
    expect(modal.textContent).toContain('Global defaults → English → Irregular Verbs')
    expect(modal.textContent).toContain('From “English”')

    const tabs = Array.from(
      modal.querySelectorAll('[role="tab"]'),
    ) as HTMLButtonElement[]
    const schedulingTab = tabs.find((el) =>
      el.textContent?.includes('Scheduling'),
    )!
    const aiTabBefore = tabs.find((el) => el.textContent?.includes('AI'))!
    expect(schedulingTab.getAttribute('aria-selected')).toBe('true')
    expect(schedulingTab.className).toContain('bg-primary')
    expect(schedulingTab.className).toContain('text-primary-foreground')
    expect(schedulingTab.className).not.toContain('bg-background')
    const schedulingBadge = schedulingTab.querySelector('span.rounded-full')
    expect(schedulingBadge?.className).toContain('text-primary-foreground')
    expect(aiTabBefore.className).not.toContain('bg-primary')
    const aiBadgeInactive = aiTabBefore.querySelector('span.rounded-full')
    expect(aiBadgeInactive?.className).toContain('text-primary')
    expect(aiBadgeInactive?.className).not.toContain('text-primary-foreground')

    // Reset individual requestRetention override
    const resetRetentionBtn = modal.querySelector(
      'button[aria-label="Reset target retention to inherited"]',
    ) as HTMLButtonElement
    expect(resetRetentionBtn).not.toBeNull()
    act(() => {
      resetRetentionBtn.click()
    })

    // Switch to AI tab and check inherited language provenance
    const aiTab = Array.from(modal.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('AI'),
    ) as HTMLButtonElement
    act(() => {
      aiTab.click()
    })
    expect(modal.textContent).toContain('From “English”')
    expect(modal.textContent).toContain('Inherit from "English"')

    // Reset all overrides
    const resetAllBtn = Array.from(modal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reset all overrides'),
    ) as HTMLButtonElement
    act(() => {
      resetAllBtn.click()
    })

    // Toggle Study & Editor -> disable deck
    const studyTab = Array.from(modal.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('Study & Editor'),
    ) as HTMLButtonElement
    act(() => {
      studyTab.click()
    })
    const enableSwitch = modal.querySelector(
      'button[role="switch"][aria-label="Enable deck in study"]',
    ) as HTMLButtonElement
    expect(enableSwitch).not.toBeNull()
    act(() => {
      enableSwitch.click()
    })

    const saveBtn = Array.from(modal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save Settings'),
    ) as HTMLButtonElement
    await act(async () => {
      saveBtn.click()
    })

    expect(updateRemSettingsMock).toHaveBeenCalledWith('verbs-doc', {})
    expect(setRemDeckDisabledMock).toHaveBeenCalledWith('verbs-doc', true)
    expect(onClose).toHaveBeenCalledTimes(1)

    act(() => {
      root.unmount()
    })
  })
})
