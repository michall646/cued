import { describe, expect, it } from 'vitest'
import {
  DEFAULT_COVER_POSITION_Y,
  REM_COVER_COLOR_PALETTES,
  REM_COVER_PAIRS,
  REM_COVER_PRESET_CATEGORIES,
  REM_COVER_PRESETS,
  applyCoverForTarget,
  clampCoverPositionY,
  computeRepositionedY,
  getCoverPresetById,
  getCoverPresetForSrc,
  hasSeparateDarkCover,
  isCoverPresetSrc,
  isExternalCoverUrl,
  isValidCoverSrc,
  makeCoverPresetSrc,
  normalizeRemCover,
  parseCoverPresetId,
  pickRandomCoverPreset,
  resolveCoverForScheme,
  resolveCoverPresetVisual,
  updateCoverPositionForScheme,
} from '@/lib/remCover'

describe('remCover helpers', () => {
  it('exposes pure-CSS categories, restores original gradients, validates pairs, and resolves legacy aliases', () => {
    expect(REM_COVER_PRESET_CATEGORIES).toEqual([
      'Matches Color',
      'Vivid',
      'Mesh',
      'Studio',
      'Solids',
    ])
    expect(REM_COVER_PRESETS.length).toBe(30)

    // Original gradients + Clear Day resolve directly without aliasing
    const directIds = [
      'daylight',
      'aurora',
      'golden-hour',
      'twilight',
      'deep-sea',
      'pine-mist',
      'glacier',
      'warm-dune',
      'obsidian',
    ]
    for (const id of directIds) {
      expect(parseCoverPresetId(`preset:${id}`)).toBe(id)
      expect(getCoverPresetById(id)?.id).toBe(id)
    }

    // All 6 adaptive Light & Dark pairs reference valid presets
    expect(REM_COVER_PAIRS.length).toBe(6)
    for (const pair of REM_COVER_PAIRS) {
      expect(getCoverPresetById(pair.lightId)).not.toBeNull()
      expect(getCoverPresetById(pair.darkId)).not.toBeNull()
    }
    expect(REM_COVER_PAIRS[0]).toEqual({
      id: 'day-sunset',
      label: 'Day & Sunset',
      lightId: 'daylight',
      darkId: 'golden-hour',
    })

    // Legacy aliases resolve to valid current preset IDs
    expect(parseCoverPresetId('preset:mountains')).toBe('glacier')
    expect(parseCoverPresetId('preset:ukiyo-wave')).toBe('deep-sea')
    expect(parseCoverPresetId('preset:swiss-grid')).toBe('dot-paper')
    expect(parseCoverPresetId('preset:blueprint-arch')).toBe('blueprint-grid')
    expect(parseCoverPresetId('preset:does-not-exist')).toBeNull()
    expect(isCoverPresetSrc('preset:does-not-exist')).toBe(false)
    expect(getCoverPresetForSrc('preset:does-not-exist')).toBeNull()
  })

  it('pickRandomCoverPreset returns a valid preset and avoids excludeId', () => {
    const excludeId = REM_COVER_PRESETS[0]!.id
    for (let i = 0; i < 20; i++) {
      const picked = pickRandomCoverPreset(excludeId)
      expect(picked.id).not.toBe(excludeId)
      expect(isCoverPresetSrc(makeCoverPresetSrc(picked.id))).toBe(true)
    }
  })

  it('validates cover source URLs safely', () => {
    expect(isValidCoverSrc('preset:aurora')).toBe(true)
    expect(isValidCoverSrc('preset:blueprint-grid')).toBe(true)
    expect(isValidCoverSrc('preset:mountains')).toBe(true)
    expect(isValidCoverSrc('media:abc123_def')).toBe(true)
    expect(isValidCoverSrc('https://example.com/banner.jpg')).toBe(true)
    expect(isValidCoverSrc('http://example.com/banner.png')).toBe(true)
    expect(isValidCoverSrc('javascript:alert(1)')).toBe(false)
    expect(isValidCoverSrc('data:image/png;base64,abc')).toBe(false)
    expect(isValidCoverSrc('preset:unknown')).toBe(false)

    expect(isExternalCoverUrl('https://example.com/a.jpg')).toBe(true)
    expect(isExternalCoverUrl('http://example.com/a.jpg')).toBe(true)
    expect(isExternalCoverUrl('media:abc123')).toBe(false)
    expect(isExternalCoverUrl('preset:aurora')).toBe(false)
  })

  it('clamps and normalizes RemCover objects including optional dark mode fields', () => {
    expect(clampCoverPositionY(undefined)).toBe(DEFAULT_COVER_POSITION_Y)
    expect(clampCoverPositionY(Number.NaN)).toBe(DEFAULT_COVER_POSITION_Y)
    expect(clampCoverPositionY(-20)).toBe(0)
    expect(clampCoverPositionY(140)).toBe(100)
    expect(clampCoverPositionY(33.7)).toBe(34)

    expect(
      normalizeRemCover({ src: '  preset:daylight  ', positionY: 120 }),
    ).toEqual({
      src: 'preset:daylight',
      positionY: 100,
    })
    expect(
      normalizeRemCover({
        src: 'https://example.com/light.jpg',
        positionY: 20,
        darkSrc: '  https://example.com/dark.jpg ',
        darkPositionY: -10,
      }),
    ).toEqual({
      src: 'https://example.com/light.jpg',
      positionY: 20,
      darkSrc: 'https://example.com/dark.jpg',
      darkPositionY: 0,
    })
    // Invalid darkSrc is dropped while valid src is preserved
    expect(
      normalizeRemCover({
        src: 'preset:aurora',
        positionY: 50,
        darkSrc: 'javascript:alert(1)',
        darkPositionY: 10,
      }),
    ).toEqual({
      src: 'preset:aurora',
      positionY: 50,
    })
    expect(normalizeRemCover({ src: 'javascript:alert(1)', positionY: 50 })).toBeNull()
    expect(normalizeRemCover(null)).toBeNull()
    expect(normalizeRemCover('preset:aurora')).toBeNull()
  })

  it('resolves, updates position, and applies covers per light/dark target', () => {
    const base = applyCoverForTarget(null, 'both', {
      src: 'preset:daylight',
      positionY: 50,
    })
    expect(base).toEqual({ src: 'preset:daylight', positionY: 50 })
    expect(hasSeparateDarkCover(base)).toBe(false)

    const withDark = applyCoverForTarget(base, 'dark', {
      src: 'preset:golden-hour',
      positionY: 75,
    })
    expect(withDark).toEqual({
      src: 'preset:daylight',
      positionY: 50,
      darkSrc: 'preset:golden-hour',
      darkPositionY: 75,
    })
    expect(hasSeparateDarkCover(withDark)).toBe(true)

    expect(resolveCoverForScheme(withDark, 'light')).toEqual({
      src: 'preset:daylight',
      positionY: 50,
      isDarkOverride: false,
    })
    expect(resolveCoverForScheme(withDark, 'dark')).toEqual({
      src: 'preset:golden-hour',
      positionY: 75,
      isDarkOverride: true,
    })

    const lightRepositioned = updateCoverPositionForScheme(withDark, 'light', 25)
    expect(lightRepositioned.positionY).toBe(25)
    expect(lightRepositioned.darkPositionY).toBe(75)

    const darkRepositioned = updateCoverPositionForScheme(withDark, 'dark', 15)
    expect(darkRepositioned.positionY).toBe(50)
    expect(darkRepositioned.darkPositionY).toBe(15)

    const lightReplaced = applyCoverForTarget(withDark, 'light', {
      src: 'preset:coral-bloom',
      positionY: 40,
    })
    expect(lightReplaced).toEqual({
      src: 'preset:coral-bloom',
      positionY: 40,
      darkSrc: 'preset:golden-hour',
      darkPositionY: 75,
    })

    const unified = applyCoverForTarget(lightReplaced, 'both', {
      src: 'preset:aurora',
      positionY: 50,
    })
    expect(unified).toEqual({ src: 'preset:aurora', positionY: 50 })
    expect(hasSeparateDarkCover(unified)).toBe(false)
  })

  it('resolves color-reactive presets dynamically from iconColor and colorScheme', () => {
    const preset = getCoverPresetById('match-mesh')!
    expect(preset.reactive).toBe('mesh')
    expect(Object.keys(REM_COVER_COLOR_PALETTES).length).toBe(12)

    const emeraldLight = resolveCoverPresetVisual(preset, {
      iconColor: 'emerald',
      colorScheme: 'light',
    })
    const roseDark = resolveCoverPresetVisual(preset, {
      iconColor: 'rose',
      colorScheme: 'dark',
    })
    const fallbackLight = resolveCoverPresetVisual(preset, {
      iconColor: null,
      colorScheme: 'light',
    })

    expect(emeraldLight.tone).toBe('light')
    expect(emeraldLight.background).toContain(
      REM_COVER_COLOR_PALETTES.emerald.accentRgb,
    )
    expect(roseDark.tone).toBe('dark')
    expect(roseDark.background).toContain(
      REM_COVER_COLOR_PALETTES.rose.accentRgb,
    )
    expect(fallbackLight.background).toContain(
      REM_COVER_COLOR_PALETTES.slate.lightStart,
    )

    const gridPreset = getCoverPresetById('match-grid')!
    const gridBlue = resolveCoverPresetVisual(gridPreset, {
      iconColor: 'blue',
      colorScheme: 'dark',
    })
    expect(gridBlue.patternOverlay?.backgroundImage).toContain(
      REM_COVER_COLOR_PALETTES.blue.highlightRgb,
    )
  })

  it('computes vertical reposition values accurately', () => {
    expect(computeRepositionedY(50, 50, 200)).toBe(25)
    expect(computeRepositionedY(50, -50, 200)).toBe(75)
    expect(computeRepositionedY(10, 100, 200)).toBe(0)
    expect(computeRepositionedY(90, -100, 200)).toBe(100)
    expect(computeRepositionedY(42, 30, 0)).toBe(42)
  })
})
