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
    expect(
      container.querySelector('[data-testid="outline-todo-overview"]'),
    ).toBeNull()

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

  it('renders todo overview with progress, Open filter, jump, and isolated status cycling', async () => {
    const onJumpHeading = vi.fn()
    const onJumpTodo = vi.fn()
    const onCycleTodo = vi.fn()
    const rems: Rem[] = [
      makeRem({ id: 'doc1', type: 'document', content: 'Plan' }),
      makeRem({
        id: 'h1',
        parentId: 'doc1',
        orderKey: 'a0',
        content: '# Prep',
        collapsed: true,
      }),
      makeRem({
        id: 't1',
        parentId: 'h1',
        orderKey: 'a0',
        content: '- [x] Outline topics',
      }),
      makeRem({
        id: 't2',
        parentId: 'h1',
        orderKey: 'a1',
        content: '- [/] Draft notes',
      }),
      makeRem({
        id: 't3',
        parentId: 'doc1',
        orderKey: 'a1',
        content: '- [ ] Review cards',
      }),
      makeRem({
        id: 't4',
        parentId: 'doc1',
        orderKey: 'a2',
        content: '- [-] Skip bonus',
      }),
    ]

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <DocumentOutline
          allRems={rems}
          rootRemId="doc1"
          onJumpToHeading={onJumpHeading}
          onJumpToTodo={onJumpTodo}
          onCycleTodo={onCycleTodo}
        />,
      )
    })

    expect(
      container.querySelector('[data-testid="outline-todo-overview"]'),
    ).not.toBeNull()
    expect(
      container
        .querySelector('[data-outline-todo-count]')
        ?.getAttribute('data-outline-todo-count'),
    ).toBe('1/3')
    expect(container.querySelector('[data-outline-todo-bar]')).not.toBeNull()
    expect(container.querySelectorAll('[data-outline-todo-item]')).toHaveLength(
      4,
    )

    // Filter to open items (todo + in_progress)
    const filterBtn = container.querySelector<HTMLButtonElement>(
      '[data-outline-todo-filter]',
    )!
    await act(async () => {
      filterBtn.click()
    })
    expect(filterBtn.getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelectorAll('[data-outline-todo-item]')).toHaveLength(
      2,
    )
    expect(container.querySelector('[data-outline-todo-item="t1"]')).toBeNull()
    expect(container.querySelector('[data-outline-todo-item="t4"]')).toBeNull()

    // Jump to t2
    const jumpBtn = container.querySelector<HTMLButtonElement>(
      '[data-outline-todo-jump="t2"]',
    )!
    await act(async () => {
      jumpBtn.click()
    })
    expect(onJumpTodo).toHaveBeenCalledWith({
      remId: 't2',
      status: 'in_progress',
      text: 'Draft notes',
      depth: 1,
      ancestorIds: ['h1'],
    })
    expect(onCycleTodo).not.toHaveBeenCalled()

    // Cycle t2 without triggering jump
    onJumpTodo.mockClear()
    const toggleBtn = container.querySelector<HTMLButtonElement>(
      '[data-outline-todo-toggle="t2"]',
    )!
    await act(async () => {
      toggleBtn.click()
    })
    expect(onCycleTodo).toHaveBeenCalledWith({
      remId: 't2',
      status: 'in_progress',
      text: 'Draft notes',
      depth: 1,
      ancestorIds: ['h1'],
    })
    expect(onJumpTodo).not.toHaveBeenCalled()

    await act(async () => {
      root.unmount()
    })
  })
})
