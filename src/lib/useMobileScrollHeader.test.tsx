// @vitest-environment happy-dom
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  useMobileScrollHeader,
  type UseMobileScrollHeaderResult,
} from '@/lib/useMobileScrollHeader'

interface HarnessProps {
  enabled: boolean
  resetKey: string
  withHero?: boolean
  onState?: (state: {
    compactTitleVisible: boolean
    scrollToTop: () => void
  }) => void
}

function Harness({
  enabled,
  resetKey,
  withHero = true,
  onState,
}: HarnessProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const result = useMobileScrollHeader({
    hostRef,
    headerRef,
    enabled,
    resetKey,
  })
  onState?.(result)

  return (
    <div ref={hostRef}>
      <header ref={headerRef} data-testid="header">
        Header
      </header>
      <div data-mobile-scroll-container="" data-testid="scroll">
        {withHero && (
          <div data-mobile-hero-title="" data-testid="hero">
            Big Editable Title
          </div>
        )}
      </div>
    </div>
  )
}

function setRect(el: Element, top: number, bottom: number) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    top,
    bottom,
    left: 0,
    right: 390,
    width: 390,
    height: bottom - top,
    x: 0,
    y: top,
    toJSON: () => ({}),
  })
}

describe('useMobileScrollHeader', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      return window.setTimeout(() => cb(performance.now()), 0)
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      window.clearTimeout(id)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    container.remove()
  })

  it('starts hidden at scrollTop = 0 and reveals compact title after scrolling past hero', async () => {
    const stateRef: { current: UseMobileScrollHeaderResult | null } = {
      current: null,
    }

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <Harness
          enabled
          resetKey="doc-1"
          onState={(s) => {
            stateRef.current = s
          }}
        />,
      )
    })

    const header = container.querySelector('[data-testid="header"]') as HTMLElement
    const scroll = container.querySelector('[data-testid="scroll"]') as HTMLElement
    const hero = container.querySelector('[data-testid="hero"]') as HTMLElement

    setRect(scroll, 48, 844)
    setRect(hero, 64, 100)
    scroll.scrollTop = 0

    await act(async () => {
      window.dispatchEvent(new Event('resize'))
      await new Promise((r) => setTimeout(r, 10))
    })

    expect(header.style.getPropertyValue('--mobile-compact-p')).toBe('0.0000')
    expect(header.style.getPropertyValue('--mobile-chrome-p')).toBe('0.0000')
    expect(hero.style.getPropertyValue('--mobile-hero-exit-p')).toBe('0.0000')
    expect(stateRef.current?.compactTitleVisible).toBe(false)

    // Scroll down past the hero title
    scroll.scrollTop = 120
    setRect(hero, -56, -20)

    await act(async () => {
      scroll.dispatchEvent(new Event('scroll'))
      await new Promise((r) => setTimeout(r, 10))
    })

    expect(header.style.getPropertyValue('--mobile-compact-p')).toBe('1.0000')
    expect(header.style.getPropertyValue('--mobile-chrome-p')).toBe('1.0000')
    expect(hero.style.getPropertyValue('--mobile-hero-exit-p')).toBe('1.0000')
    expect(stateRef.current?.compactTitleVisible).toBe(true)

    await act(async () => {
      root.unmount()
    })
  })

  it('invokes scrollTo({ top: 0 }) when scrollToTop is called', async () => {
    let scrollToTopFn: (() => void) | undefined

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <Harness
          enabled
          resetKey="doc-1"
          onState={(s) => {
            scrollToTopFn = s.scrollToTop
          }}
        />,
      )
    })

    const scroll = container.querySelector('[data-testid="scroll"]') as HTMLElement
    const scrollToSpy = vi.fn()
    scroll.scrollTo = scrollToSpy

    act(() => {
      scrollToTopFn?.()
    })

    expect(scrollToSpy).toHaveBeenCalledTimes(1)
    expect(scrollToSpy).toHaveBeenCalledWith(
      expect.objectContaining({ top: 0 }),
    )

    await act(async () => {
      root.unmount()
    })
  })

  it('falls back immediately to visible compact title when view has no hero element', async () => {
    let latestVisible = false

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <Harness
          enabled
          resetKey="empty"
          withHero={false}
          onState={(s) => {
            latestVisible = s.compactTitleVisible
          }}
        />,
      )
    })

    const header = container.querySelector('[data-testid="header"]') as HTMLElement
    expect(header.style.getPropertyValue('--mobile-compact-p')).toBe('1.0000')
    expect(header.style.getPropertyValue('--mobile-chrome-p')).toBe('1.0000')
    expect(latestVisible).toBe(true)

    await act(async () => {
      root.unmount()
    })
  })

  it('clears inline CSS variables when disabled', async () => {
    const root = createRoot(container)
    await act(async () => {
      root.render(<Harness enabled resetKey="doc-1" withHero={false} />)
    })

    const header = container.querySelector('[data-testid="header"]') as HTMLElement
    expect(header.style.getPropertyValue('--mobile-compact-p')).toBe('1.0000')

    await act(async () => {
      root.render(<Harness enabled={false} resetKey="doc-1" withHero={false} />)
    })

    expect(header.style.getPropertyValue('--mobile-compact-p')).toBe('')
    expect(header.style.getPropertyValue('--mobile-chrome-p')).toBe('')

    await act(async () => {
      root.unmount()
    })
  })
})
