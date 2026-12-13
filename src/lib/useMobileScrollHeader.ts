import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import {
  computeMobileHeaderScrollState,
  type MobileHeaderScrollState,
} from '@/lib/mobileHeaderScroll'

export interface UseMobileScrollHeaderOptions {
  hostRef: RefObject<HTMLElement | null>
  headerRef: RefObject<HTMLElement | null>
  enabled: boolean
  resetKey: string
}

export interface UseMobileScrollHeaderResult {
  compactTitleVisible: boolean
  scrollToTop: () => void
}

const FALLBACK_STATE: MobileHeaderScrollState = {
  chromeProgress: 1,
  heroExitProgress: 1,
  compactTitleProgress: 1,
  compactTitleVisible: true,
}

function applyCssVars(
  headerEl: HTMLElement | null,
  heroEl: HTMLElement | null,
  state: MobileHeaderScrollState,
) {
  if (headerEl) {
    headerEl.style.setProperty('--mobile-chrome-p', state.chromeProgress.toFixed(4))
    headerEl.style.setProperty(
      '--mobile-compact-p',
      state.compactTitleProgress.toFixed(4),
    )
  }
  if (heroEl) {
    heroEl.style.setProperty(
      '--mobile-hero-exit-p',
      state.heroExitProgress.toFixed(4),
    )
  }
}

function clearHeaderCssVars(headerEl: HTMLElement | null) {
  if (!headerEl) return
  headerEl.style.removeProperty('--mobile-chrome-p')
  headerEl.style.removeProperty('--mobile-compact-p')
}

function clearHeroCssVars(heroEl: HTMLElement | null) {
  if (!heroEl) return
  heroEl.style.removeProperty('--mobile-hero-exit-p')
}

/**
 * Links the mobile app header's compact title and chrome border/backdrop
 * directly to the active view's scroll container and hero title position.
 */
export function useMobileScrollHeader({
  hostRef,
  headerRef,
  enabled,
  resetKey,
}: UseMobileScrollHeaderOptions): UseMobileScrollHeaderResult {
  const [compactTitleVisible, setCompactTitleVisible] = useState(false)
  const trackedHeroRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!enabled) {
      clearHeaderCssVars(headerRef.current)
      clearHeroCssVars(trackedHeroRef.current)
      trackedHeroRef.current = null
      return
    }

    const hostEl = hostRef.current
    const scrollEl =
      hostEl?.querySelector<HTMLElement>('[data-mobile-scroll-container]') ?? null
    let rafId: number | null = null
    let resizeObserver: ResizeObserver | null = null

    const syncTrackedHero = (nextHeroEl: HTMLElement | null) => {
      if (trackedHeroRef.current === nextHeroEl) return
      if (trackedHeroRef.current) {
        clearHeroCssVars(trackedHeroRef.current)
        resizeObserver?.unobserve(trackedHeroRef.current)
      }
      trackedHeroRef.current = nextHeroEl
      if (nextHeroEl) {
        resizeObserver?.observe(nextHeroEl)
      }
    }

    const measure = () => {
      const headerEl = headerRef.current
      if (!scrollEl) {
        syncTrackedHero(null)
        applyCssVars(headerEl, null, FALLBACK_STATE)
        setCompactTitleVisible((prev) =>
          prev === FALLBACK_STATE.compactTitleVisible
            ? prev
            : FALLBACK_STATE.compactTitleVisible,
        )
        return
      }

      const heroEl = scrollEl.querySelector<HTMLElement>('[data-mobile-hero-title]')
      syncTrackedHero(heroEl)

      const containerTop = scrollEl.getBoundingClientRect().top
      const heroRect = heroEl ? heroEl.getBoundingClientRect() : null
      const state = computeMobileHeaderScrollState({
        scrollTop: scrollEl.scrollTop,
        containerTop,
        heroTop: heroRect ? heroRect.top : null,
        heroBottom: heroRect ? heroRect.bottom : null,
      })

      applyCssVars(headerEl, heroEl, state)
      setCompactTitleVisible((prev) =>
        prev === state.compactTitleVisible ? prev : state.compactTitleVisible,
      )
    }

    const scheduleMeasure = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        measure()
      })
    }

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleMeasure)
      if (scrollEl) {
        resizeObserver.observe(scrollEl)
      }
    }

    measure()
    scheduleMeasure()

    scrollEl?.addEventListener('scroll', scheduleMeasure, { passive: true })
    window.addEventListener('resize', scheduleMeasure)

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      scrollEl?.removeEventListener('scroll', scheduleMeasure)
      window.removeEventListener('resize', scheduleMeasure)
      resizeObserver?.disconnect()
      clearHeroCssVars(trackedHeroRef.current)
      trackedHeroRef.current = null
    }
  }, [enabled, resetKey, hostRef, headerRef])

  const scrollToTop = useCallback(() => {
    const scrollEl =
      hostRef.current?.querySelector<HTMLElement>('[data-mobile-scroll-container]') ??
      null
    if (!scrollEl) return

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (typeof scrollEl.scrollTo === 'function') {
      scrollEl.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
    } else {
      scrollEl.scrollTop = 0
    }
  }, [hostRef])

  return {
    compactTitleVisible: enabled && compactTitleVisible,
    scrollToTop,
  }
}
