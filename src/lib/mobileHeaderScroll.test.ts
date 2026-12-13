import { describe, expect, it } from 'vitest'
import { computeMobileHeaderScrollState } from '@/lib/mobileHeaderScroll'

describe('computeMobileHeaderScrollState', () => {
  it('returns zeroed state at scrollTop = 0 and during negative rubber-band overscroll', () => {
    const atTop = computeMobileHeaderScrollState({
      scrollTop: 0,
      containerTop: 48,
      heroTop: 64,
      heroBottom: 104,
    })
    expect(atTop).toEqual({
      chromeProgress: 0,
      heroExitProgress: 0,
      compactTitleProgress: 0,
      compactTitleVisible: false,
    })

    const overscrolled = computeMobileHeaderScrollState({
      scrollTop: -24,
      containerTop: 48,
      heroTop: 88,
      heroBottom: 128,
    })
    expect(overscrolled).toEqual({
      chromeProgress: 0,
      heroExitProgress: 0,
      compactTitleProgress: 0,
      compactTitleVisible: false,
    })
  })

  it('ramps chromeProgress over 0..24px while breadcrumbs keep hero below transition window', () => {
    const mid = computeMobileHeaderScrollState({
      scrollTop: 12,
      containerTop: 48,
      heroTop: 80,
      heroBottom: 116, // relBottom = 68 > transitionWindow (36)
    })
    expect(mid.chromeProgress).toBeCloseTo(0.5, 5)
    expect(mid.heroExitProgress).toBe(0)
    expect(mid.compactTitleProgress).toBe(0)
    expect(mid.compactTitleVisible).toBe(false)

    const fullChrome = computeMobileHeaderScrollState({
      scrollTop: 24,
      containerTop: 48,
      heroTop: 68,
      heroBottom: 104, // relBottom = 56 > 36
    })
    expect(fullChrome.chromeProgress).toBe(1)
    expect(fullChrome.heroExitProgress).toBe(0)
    expect(fullChrome.compactTitleProgress).toBe(0)
    expect(fullChrome.compactTitleVisible).toBe(false)
  })

  it('delays compact title entry until heroExitProgress passes 0.25 then eases smoothly', () => {
    // heroHeight = 36 -> transitionWindow = 36
    // relBottom = 27 -> heroExitProgress = (36 - 27) / 36 = 0.25 -> compactTitleProgress = 0
    const threshold = computeMobileHeaderScrollState({
      scrollTop: 30,
      containerTop: 48,
      heroTop: 39,
      heroBottom: 75,
    })
    expect(threshold.heroExitProgress).toBeCloseTo(0.25, 5)
    expect(threshold.compactTitleProgress).toBe(0)
    expect(threshold.compactTitleVisible).toBe(false)

    // relBottom = 18 -> heroExitProgress = 0.5 -> compactRaw = (0.5 - 0.25) / 0.75 = 1/3
    // easeOutCubic(1/3) = 1 - (2/3)^3 = 19/27 ~= 0.7037
    const midway = computeMobileHeaderScrollState({
      scrollTop: 39,
      containerTop: 48,
      heroTop: 30,
      heroBottom: 66,
    })
    expect(midway.heroExitProgress).toBeCloseTo(0.5, 5)
    expect(midway.compactTitleProgress).toBeCloseTo(1 - Math.pow(2 / 3, 3), 5)
    expect(midway.compactTitleVisible).toBe(true)
  })

  it('caps transition window at 40px for multi-line wrapped hero titles', () => {
    // heroHeight = 72 -> transitionWindow = 40
    // relBottom = 42 -> still outside final 40px, so no exit yet
    const beforeWindow = computeMobileHeaderScrollState({
      scrollTop: 40,
      containerTop: 48,
      heroTop: 18,
      heroBottom: 90,
    })
    expect(beforeWindow.heroExitProgress).toBe(0)
    expect(beforeWindow.compactTitleProgress).toBe(0)

    // relBottom = 20 -> heroExitProgress = (40 - 20) / 40 = 0.5
    const insideWindow = computeMobileHeaderScrollState({
      scrollTop: 62,
      containerTop: 48,
      heroTop: -4,
      heroBottom: 68,
    })
    expect(insideWindow.heroExitProgress).toBeCloseTo(0.5, 5)
    expect(insideWindow.compactTitleProgress).toBeGreaterThan(0.5)
    expect(insideWindow.compactTitleVisible).toBe(true)
  })

  it('reaches full compact state once hero scrolls completely past containerTop', () => {
    const pastHero = computeMobileHeaderScrollState({
      scrollTop: 96,
      containerTop: 48,
      heroTop: -12,
      heroBottom: 24, // relBottom = -24 <= 0
    })
    expect(pastHero).toEqual({
      chromeProgress: 1,
      heroExitProgress: 1,
      compactTitleProgress: 1,
      compactTitleVisible: true,
    })
  })

  it('falls back immediately to full compact header when hero title is missing', () => {
    const missing = computeMobileHeaderScrollState({
      scrollTop: 0,
      containerTop: 48,
      heroTop: null,
      heroBottom: null,
    })
    expect(missing).toEqual({
      chromeProgress: 1,
      heroExitProgress: 1,
      compactTitleProgress: 1,
      compactTitleVisible: true,
    })
  })
})
