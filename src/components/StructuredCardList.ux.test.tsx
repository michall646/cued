// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { StructuredCardList } from '@/components/StructuredCardList'
import type { StructuredCardItem } from '@/types/domain'

const SAMPLE_ITEMS: StructuredCardItem[] = [
  { remId: 'i1', text: 'Vitamin A', depth: 0 },
  { remId: 'i2', text: 'Vision (retinal)', depth: 1 },
  { remId: 'i3', text: 'Vitamin D', depth: 0 },
  { remId: 'i4', text: 'Calcium absorption', depth: 1 },
  { remId: 'i5', text: 'Vitamin E', depth: 0 },
  { remId: 'i6', text: 'Antioxidant protection', depth: 1 },
  { remId: 'i7', text: 'Vitamin K', depth: 0 },
]

describe('StructuredCardList enhanced UX (#42)', () => {
  let container: HTMLDivElement | null = null

  afterEach(() => {
    container?.remove()
    container = null
  })

  it('renders capped hidden preview skeletons, indent guides, and overflow indicator when unrevealed', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <StructuredCardList
          items={SAMPLE_ITEMS}
          fallbackText=""
          variant="multiline"
          hiddenPreview
        />,
      )
    })

    expect(container.querySelectorAll('[data-hidden-item]')).toHaveLength(6)
    expect(container.querySelectorAll('[data-indent-guide]').length).toBeGreaterThan(0)
    expect(container.textContent).toContain('+1 more point')
    expect(container.textContent).not.toContain('Vitamin A')

    act(() => {
      root.unmount()
    })
  })

  it('renders non-interactive skeletons in full hidden preview and reveals missed-item marking after reveal', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <StructuredCardList
          items={SAMPLE_ITEMS.slice(0, 4)}
          fallbackText=""
          variant="multiline"
          hiddenPreview
        />,
      )
    })

    // No clickable checkboxes on blank pre-reveal skeleton bars
    expect(container.querySelectorAll('[data-check-item]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-hidden-item]')).toHaveLength(4)

    act(() => {
      root.render(
        <StructuredCardList
          items={SAMPLE_ITEMS.slice(0, 4)}
          fallbackText=""
          variant="multiline"
          checkable
        />,
      )
    })

    const statusBefore = container.querySelector(
      '[data-testid="list-selfcheck-status"]',
    )
    expect(statusBefore?.textContent).toContain('Tap any item you missed')
    expect(statusBefore?.textContent).toContain('All recalled')
    expect(container.querySelectorAll('[data-revealed-item]')).toHaveLength(4)

    const revCheck = container.querySelector(
      '[data-check-item="i1"]',
    ) as HTMLButtonElement
    act(() => {
      revCheck.click()
    })
    expect(revCheck.getAttribute('aria-pressed')).toBe('true')
    expect(revCheck.getAttribute('data-missed-item')).toBe('true')
    expect(
      container.querySelector('[data-testid="list-selfcheck-status"]')?.textContent,
    ).toContain('1 missed')

    const clearBtn = container.querySelector(
      '[data-testid="list-clear-missed-btn"]',
    ) as HTMLButtonElement
    expect(clearBtn).not.toBeNull()
    act(() => {
      clearBtn.click()
    })
    expect(
      container.querySelector('[data-testid="list-selfcheck-status"]')?.textContent,
    ).toContain('All recalled')

    act(() => {
      root.unmount()
    })
  })

  it('shows already-recalled context visibly while hiding only missed items in Missed-only focus mode', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    const recalledContextIds = new Set(['i1', 'i3'])

    act(() => {
      root.render(
        <StructuredCardList
          items={SAMPLE_ITEMS.slice(0, 4)}
          fallbackText=""
          variant="multiline"
          hiddenPreview
          recalledContextIds={recalledContextIds}
        />,
      )
    })

    expect(container.querySelectorAll('[data-context-item]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-hidden-item]')).toHaveLength(2)
    expect(container.textContent).toContain('Vitamin A')
    expect(container.textContent).toContain('Vitamin D')
    expect(container.textContent).not.toContain('Vision (retinal)')
    expect(container.textContent).not.toContain('Calcium absorption')

    act(() => {
      root.unmount()
    })
  })

  it('syncs ordered step badge and top-level bullet dot to accentColor', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <StructuredCardList
          items={SAMPLE_ITEMS.slice(0, 4)}
          fallbackText=""
          variant="ordered_list"
          revealedStepCount={1}
          accentColor="purple"
        />,
      )
    })

    const stepBadge = container.querySelector('[data-revealed-step="1"] span')
    expect(stepBadge?.className).toContain('bg-purple-500/12')
    expect(stepBadge?.className).toContain('text-purple-700')

    act(() => {
      root.render(
        <StructuredCardList
          items={SAMPLE_ITEMS.slice(0, 4)}
          fallbackText=""
          variant="multiline"
          accentColor="purple"
        />,
      )
    })

    const topBullet = container.querySelector('[data-bullet-depth="0"]')
    expect(topBullet?.className).toContain('bg-purple-500')

    act(() => {
      root.unmount()
    })
  })
})
