export const CHROME_SCROLL_RANGE_PX = 24
export const HERO_TRANSITION_MIN_PX = 24
export const HERO_TRANSITION_MAX_PX = 40
export const COMPACT_TITLE_START = 0.25

export interface MobileHeaderScrollMetrics {
  scrollTop: number
  containerTop: number
  heroTop: number | null
  heroBottom: number | null
}

export interface MobileHeaderScrollState {
  chromeProgress: number
  heroExitProgress: number
  compactTitleProgress: number
  compactTitleVisible: boolean
}

function clamp01(value: number): number {
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

function easeOutCubic(t: number): number {
  const clamped = clamp01(t)
  return 1 - Math.pow(1 - clamped, 3)
}

/**
 * Computes normalized scroll progress values for the mobile header handoff
 * between the in-page hero title and the compact top bar title.
 */
export function computeMobileHeaderScrollState({
  scrollTop,
  containerTop,
  heroTop,
  heroBottom,
}: MobileHeaderScrollMetrics): MobileHeaderScrollState {
  if (heroTop === null || heroBottom === null) {
    return {
      chromeProgress: 1,
      heroExitProgress: 1,
      compactTitleProgress: 1,
      compactTitleVisible: true,
    }
  }

  if (scrollTop <= 0) {
    return {
      chromeProgress: 0,
      heroExitProgress: 0,
      compactTitleProgress: 0,
      compactTitleVisible: false,
    }
  }

  const relBottom = heroBottom - containerTop
  const heroHeight = Math.max(1, heroBottom - heroTop)
  const transitionWindow = Math.min(
    Math.max(heroHeight, HERO_TRANSITION_MIN_PX),
    HERO_TRANSITION_MAX_PX,
  )

  const heroExitProgress = clamp01((transitionWindow - relBottom) / transitionWindow)
  const compactRaw = clamp01(
    (heroExitProgress - COMPACT_TITLE_START) / (1 - COMPACT_TITLE_START),
  )
  const compactTitleProgress = easeOutCubic(compactRaw)
  const chromeProgress = Math.max(
    clamp01(scrollTop / CHROME_SCROLL_RANGE_PX),
    compactTitleProgress,
  )

  return {
    chromeProgress,
    heroExitProgress,
    compactTitleProgress,
    compactTitleVisible: compactTitleProgress >= 0.5,
  }
}
