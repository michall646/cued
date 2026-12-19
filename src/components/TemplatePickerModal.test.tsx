// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TemplatePickerModal } from '@/components/TemplatePickerModal'
import type { Rem } from '@/types/domain'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
    updatedHlc: '0',
    deletedAt: null,
    ...overrides,
  }
}

describe('TemplatePickerModal', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
  })

  it('lists user-saved and built-in templates, previews tree, and calls onSelectTemplate', async () => {
    const onSelectTemplate = vi.fn()
    const onClose = vi.fn()
    const rems: Rem[] = [
      makeRem({
        id: 'tpl-doc',
        type: 'document',
        content: 'My OSCE Checklist',
        isTemplate: true,
      }),
      makeRem({
        id: 'tpl-b1',
        parentId: 'tpl-doc',
        orderKey: 'a0',
        content: 'History :: SOCRATES',
      }),
    ]

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <TemplatePickerModal
          open
          mode="insert"
          allRems={rems}
          onClose={onClose}
          onSelectTemplate={onSelectTemplate}
        />,
      )
    })

    expect(container.textContent).toContain('My OSCE Checklist')
    expect(container.textContent).toContain('Lecture Notes')

    const userBtn = container.querySelector<HTMLButtonElement>(
      '[data-template-option="user-tpl-doc"]',
    )!
    await act(async () => {
      userBtn.click()
    })
    expect(container.textContent).toContain('History :: SOCRATES')

    const applyBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="template-apply-btn"]',
    )!
    await act(async () => {
      applyBtn.click()
    })

    expect(onSelectTemplate).toHaveBeenCalledTimes(1)
    expect(onSelectTemplate.mock.calls[0]?.[0]?.name).toBe('My OSCE Checklist')
    expect(onClose).toHaveBeenCalledTimes(1)

    await act(async () => {
      root.unmount()
    })
  })
})
