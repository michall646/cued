// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('Tabs', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
  })

  it('supports uncontrolled switching, high-contrast active classes, and TabsContent visibility', () => {
    const root = createRoot(container)
    act(() => {
      root.render(
        <Tabs defaultValue="first">
          <TabsList aria-label="Sample sections">
            <TabsTrigger value="first">First</TabsTrigger>
            <TabsTrigger value="second">Second</TabsTrigger>
          </TabsList>
          <TabsContent value="first">Panel One</TabsContent>
          <TabsContent value="second">Panel Two</TabsContent>
        </Tabs>,
      )
    })

    const tablist = container.querySelector('[role="tablist"]') as HTMLElement
    expect(tablist).not.toBeNull()
    expect(tablist.className).toContain('bg-muted/65')
    expect(tablist.className).toContain('border-border')

    const [firstTab, secondTab] = Array.from(
      tablist.querySelectorAll('[role="tab"]'),
    ) as HTMLButtonElement[]

    expect(firstTab.getAttribute('aria-selected')).toBe('true')
    expect(firstTab.getAttribute('data-state')).toBe('active')
    expect(firstTab.tabIndex).toBe(0)
    expect(firstTab.className).toContain('bg-primary')
    expect(firstTab.className).toContain('text-primary-foreground')
    expect(firstTab.className).toContain('shadow-xs')
    expect(firstTab.className).not.toContain('bg-background')

    expect(secondTab.getAttribute('aria-selected')).toBe('false')
    expect(secondTab.getAttribute('data-state')).toBe('inactive')
    expect(secondTab.tabIndex).toBe(-1)
    expect(secondTab.className).toContain('text-muted-foreground')
    expect(secondTab.className).not.toContain('bg-primary')

    expect(container.textContent).toContain('Panel One')
    expect(container.textContent).not.toContain('Panel Two')

    act(() => {
      secondTab.click()
    })

    expect(secondTab.getAttribute('aria-selected')).toBe('true')
    expect(secondTab.getAttribute('data-state')).toBe('active')
    expect(secondTab.tabIndex).toBe(0)
    expect(secondTab.className).toContain('bg-primary')
    expect(firstTab.getAttribute('aria-selected')).toBe('false')
    expect(firstTab.tabIndex).toBe(-1)
    expect(container.textContent).toContain('Panel Two')
    expect(container.textContent).not.toContain('Panel One')

    act(() => {
      root.unmount()
    })
  })

  it('supports controlled mode and calls onValueChange', () => {
    const onChangeSpy = vi.fn()

    function ControlledDemo() {
      const [val, setVal] = useState<'a' | 'b'>('a')
      return (
        <Tabs
          value={val}
          onValueChange={(next) => {
            onChangeSpy(next)
            setVal(next)
          }}
        >
          <TabsList aria-label="Controlled tabs">
            <TabsTrigger value="a">Tab A</TabsTrigger>
            <TabsTrigger value="b">Tab B</TabsTrigger>
          </TabsList>
          <TabsContent value="a">Content A</TabsContent>
          <TabsContent value="b">Content B</TabsContent>
        </Tabs>
      )
    }

    const root = createRoot(container)
    act(() => {
      root.render(<ControlledDemo />)
    })

    const [tabA, tabB] = Array.from(
      container.querySelectorAll('[role="tab"]'),
    ) as HTMLButtonElement[]
    expect(tabA.getAttribute('aria-selected')).toBe('true')
    expect(container.textContent).toContain('Content A')

    act(() => {
      tabB.click()
    })

    expect(onChangeSpy).toHaveBeenCalledWith('b')
    expect(tabB.getAttribute('aria-selected')).toBe('true')
    expect(container.textContent).toContain('Content B')

    act(() => {
      root.unmount()
    })
  })

  it('supports ArrowRight, ArrowLeft, Home, End keyboard navigation and skips disabled tabs', () => {
    const root = createRoot(container)
    act(() => {
      root.render(
        <Tabs defaultValue="one">
          <TabsList aria-label="Keyboard tabs">
            <TabsTrigger value="one">One</TabsTrigger>
            <TabsTrigger value="two" disabled>
              Two
            </TabsTrigger>
            <TabsTrigger value="three">Three</TabsTrigger>
            <TabsTrigger value="four">Four</TabsTrigger>
          </TabsList>
        </Tabs>,
      )
    })

    const tabs = Array.from(
      container.querySelectorAll('[role="tab"]'),
    ) as HTMLButtonElement[]
    const [one, two, three, four] = tabs

    act(() => {
      one.focus()
      one.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(three)
    expect(three.getAttribute('aria-selected')).toBe('true')
    expect(two.getAttribute('aria-selected')).toBe('false')

    act(() => {
      three.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(four)
    expect(four.getAttribute('aria-selected')).toBe('true')

    act(() => {
      four.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(one)
    expect(one.getAttribute('aria-selected')).toBe('true')

    act(() => {
      one.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(four)
    expect(four.getAttribute('aria-selected')).toBe('true')

    act(() => {
      four.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(one)
    expect(one.getAttribute('aria-selected')).toBe('true')

    act(() => {
      root.unmount()
    })
  })
})
