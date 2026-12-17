// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentOutline } from '@/components/DocumentOutline'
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

describe('DocumentOutline', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
  })

  it('renders document headings and triggers jump with ancestorIds', async () => {
    const onJump = vi.fn()
    const rems: Rem[] = [
      makeRem({ id: 'doc1', type: 'document', content: 'Anatomy' }),
      makeRem({ id: 'h1', parentId: 'doc1', orderKey: 'a0', content: '# Upper Limb' }),
      makeRem({
        id: 'p1',
        parentId: 'h1',
        orderKey: 'a0',
        content: 'Overview bullet',
        collapsed: true,
      }),
      makeRem({
        id: 'h2',
        parentId: 'p1',
        orderKey: 'a0',
        content: '## Brachial Plexus',
      }),
    ]

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <DocumentOutline
          allRems={rems}
          rootRemId="doc1"
          onJumpToHeading={onJump}
        />,
      )
    })

    expect(container.textContent).toContain('Upper Limb')
    expect(container.textContent).toContain('Brachial Plexus')

    const h2Btn = container.querySelector<HTMLButtonElement>(
      '[data-outline-item="h2"]',
    )!
    await act(async () => {
      h2Btn.click()
    })

    expect(onJump).toHaveBeenCalledWith({
      remId: 'h2',
      level: 2,
      text: 'Brachial Plexus',
      depth: 2,
      ancestorIds: ['h1', 'p1'],
    })

    await act(async () => {
      root.unmount()
    })
  })
})
