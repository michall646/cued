import { isSafeImageUrl } from '@/lib/media'
import type { RemColor, RemCover } from '@/types/domain'

export const COVER_PRESET_PREFIX = 'preset:'
export const DEFAULT_COVER_POSITION_Y = 50

export const REM_COVER_PRESET_CATEGORIES = [
  'Matches Color',
  'Vivid',
  'Mesh',
  'Studio',
  'Solids',
] as const

export type RemCoverPresetCategory = (typeof REM_COVER_PRESET_CATEGORIES)[number]

export type RemCoverTarget = 'both' | 'light' | 'dark'

export type RemCoverReactiveKind =
  | 'glow'
  | 'mesh'
  | 'grid'
  | 'dots'
  | 'slats'
  | 'wash'

export interface RemCoverPatternOverlay {
  backgroundImage: string
  backgroundSize?: string
  opacity?: number
}

export interface RemCoverPreset {
  id: string
  label: string
  category: RemCoverPresetCategory
  tone: 'light' | 'dark'
  background: string
  patternOverlay?: RemCoverPatternOverlay
  reactive?: RemCoverReactiveKind
}

export interface RemCoverPair {
  id: string
  label: string
  lightId: string
  darkId: string
}

interface CoverColorPalette {
  lightStart: string
  lightMid: string
  lightEnd: string
  darkStart: string
  darkMid: string
  darkEnd: string
  accentRgb: string
  companionRgb: string
  highlightRgb: string
}

export const REM_COVER_COLOR_PALETTES: Record<RemColor, CoverColorPalette> = {
  slate: {
    lightStart: '#f8fafc',
    lightMid: '#e2e8f0',
    lightEnd: '#cbd5e1',
    darkStart: '#0f172a',
    darkMid: '#1e293b',
    darkEnd: '#334155',
    accentRgb: '100, 116, 139',
    companionRgb: '148, 163, 184',
    highlightRgb: '226, 232, 240',
  },
  red: {
    lightStart: '#fef2f2',
    lightMid: '#fecaca',
    lightEnd: '#fca5a5',
    darkStart: '#26080a',
    darkMid: '#6b141a',
    darkEnd: '#991b1b',
    accentRgb: '239, 68, 68',
    companionRgb: '249, 115, 22',
    highlightRgb: '254, 202, 202',
  },
  orange: {
    lightStart: '#fff7ed',
    lightMid: '#fed7aa',
    lightEnd: '#fdba74',
    darkStart: '#261005',
    darkMid: '#7c2d12',
    darkEnd: '#c2410c',
    accentRgb: '249, 115, 22',
    companionRgb: '245, 158, 11',
    highlightRgb: '254, 215, 170',
  },
  amber: {
    lightStart: '#fffdf2',
    lightMid: '#fef08a',
    lightEnd: '#fcd34d',
    darkStart: '#1a1305',
    darkMid: '#573808',
    darkEnd: '#94610c',
    accentRgb: '251, 191, 36',
    companionRgb: '245, 158, 11',
    highlightRgb: '254, 249, 195',
  },
  emerald: {
    lightStart: '#ecfdf5',
    lightMid: '#a7f3d0',
    lightEnd: '#6ee7b7',
    darkStart: '#041f18',
    darkMid: '#064e3b',
    darkEnd: '#047857',
    accentRgb: '16, 185, 129',
    companionRgb: '20, 184, 166',
    highlightRgb: '167, 243, 208',
  },
  teal: {
    lightStart: '#f0fdfa',
    lightMid: '#99f6e4',
    lightEnd: '#5eead4',
    darkStart: '#042022',
    darkMid: '#134e4a',
    darkEnd: '#0f766e',
    accentRgb: '20, 184, 166',
    companionRgb: '6, 182, 212',
    highlightRgb: '153, 246, 228',
  },
  sky: {
    lightStart: '#f0f9ff',
    lightMid: '#bae6fd',
    lightEnd: '#7dd3fc',
    darkStart: '#081b2e',
    darkMid: '#0c4a6e',
    darkEnd: '#0369a1',
    accentRgb: '14, 165, 233',
    companionRgb: '59, 130, 246',
    highlightRgb: '186, 230, 253',
  },
  blue: {
    lightStart: '#eff6ff',
    lightMid: '#bfdbfe',
    lightEnd: '#93c5fd',
    darkStart: '#091533',
    darkMid: '#1e3a8a',
    darkEnd: '#1d4ed8',
    accentRgb: '59, 130, 246',
    companionRgb: '99, 102, 241',
    highlightRgb: '191, 219, 254',
  },
  indigo: {
    lightStart: '#eef2ff',
    lightMid: '#c7d2fe',
    lightEnd: '#a5b4fc',
    darkStart: '#0e0f2b',
    darkMid: '#312e81',
    darkEnd: '#4338ca',
    accentRgb: '99, 102, 241',
    companionRgb: '139, 92, 246',
    highlightRgb: '199, 210, 254',
  },
  purple: {
    lightStart: '#faf5ff',
    lightMid: '#e9d5ff',
    lightEnd: '#d8b4fe',
    darkStart: '#1b0b2e',
    darkMid: '#581c87',
    darkEnd: '#7e22ce',
    accentRgb: '168, 85, 247',
    companionRgb: '236, 72, 153',
    highlightRgb: '233, 213, 255',
  },
  pink: {
    lightStart: '#fdf2f8',
    lightMid: '#fbcfe8',
    lightEnd: '#f9a8d4',
    darkStart: '#29091a',
    darkMid: '#831843',
    darkEnd: '#be185d',
    accentRgb: '236, 72, 153',
    companionRgb: '168, 85, 247',
    highlightRgb: '251, 207, 232',
  },
  rose: {
    lightStart: '#fff1f2',
    lightMid: '#fecdd3',
    lightEnd: '#fda4af',
    darkStart: '#2a0712',
    darkMid: '#881337',
    darkEnd: '#be123c',
    accentRgb: '244, 63, 94',
    companionRgb: '249, 115, 22',
    highlightRgb: '254, 205, 211',
  },
}

export function resolveCoverPresetVisual(
  preset: RemCoverPreset,
  options: { iconColor?: RemColor | null; colorScheme?: 'light' | 'dark' } = {},
): {
  background: string
  patternOverlay?: RemCoverPatternOverlay
  tone: 'light' | 'dark'
} {
  if (!preset.reactive) {
    return {
      background: preset.background,
      patternOverlay: preset.patternOverlay,
      tone: preset.tone,
    }
  }

  const scheme = options.colorScheme ?? 'light'
  const isDark = scheme === 'dark'
  const palette =
    REM_COVER_COLOR_PALETTES[options.iconColor ?? 'slate'] ??
    REM_COVER_COLOR_PALETTES.slate

  const base = isDark
    ? `linear-gradient(135deg, ${palette.darkStart} 0%, ${palette.darkMid} 54%, ${palette.darkEnd} 100%)`
    : `linear-gradient(135deg, ${palette.lightStart} 0%, ${palette.lightMid} 56%, ${palette.lightEnd} 100%)`

  switch (preset.reactive) {
    case 'glow':
      return {
        tone: isDark ? 'dark' : 'light',
        background: isDark
          ? `radial-gradient(circle at 22% 24%, rgba(${palette.accentRgb}, 0.52), transparent 52%), radial-gradient(circle at 82% 76%, rgba(${palette.companionRgb}, 0.34), transparent 54%), ${base}`
          : `radial-gradient(circle at 20% 24%, rgba(255, 255, 255, 0.8), transparent 48%), radial-gradient(circle at 80% 72%, rgba(${palette.accentRgb}, 0.34), transparent 54%), ${base}`,
      }
    case 'mesh':
      return {
        tone: isDark ? 'dark' : 'light',
        background: isDark
          ? `radial-gradient(circle at 16% 24%, rgba(${palette.accentRgb}, 0.62), transparent 48%), radial-gradient(circle at 56% 18%, rgba(${palette.companionRgb}, 0.48), transparent 50%), radial-gradient(circle at 84% 78%, rgba(${palette.highlightRgb}, 0.24), transparent 52%), linear-gradient(135deg, #090b12 0%, ${palette.darkStart} 48%, ${palette.darkMid} 100%)`
          : `radial-gradient(circle at 14% 26%, rgba(${palette.accentRgb}, 0.42), transparent 48%), radial-gradient(circle at 54% 16%, rgba(${palette.companionRgb}, 0.34), transparent 50%), radial-gradient(circle at 86% 74%, rgba(255, 255, 255, 0.78), transparent 52%), linear-gradient(135deg, ${palette.lightStart} 0%, ${palette.lightMid} 54%, ${palette.lightEnd} 100%)`,
      }
    case 'grid':
      return {
        tone: isDark ? 'dark' : 'light',
        background: isDark
          ? `radial-gradient(ellipse at 50% 0%, rgba(${palette.accentRgb}, 0.38), transparent 60%), linear-gradient(180deg, ${palette.darkStart} 0%, #090b10 100%)`
          : `radial-gradient(ellipse at 78% 18%, rgba(255, 255, 255, 0.68), transparent 52%), linear-gradient(135deg, ${palette.lightStart} 0%, ${palette.lightMid} 100%)`,
        patternOverlay: {
          backgroundImage: isDark
            ? `linear-gradient(rgba(${palette.highlightRgb}, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(${palette.highlightRgb}, 0.14) 1px, transparent 1px)`
            : `linear-gradient(rgba(${palette.accentRgb}, 0.2) 1px, transparent 1px), linear-gradient(90deg, rgba(${palette.accentRgb}, 0.2) 1px, transparent 1px)`,
          backgroundSize: '28px 28px',
        },
      }
    case 'dots':
      return {
        tone: isDark ? 'dark' : 'light',
        background: base,
        patternOverlay: {
          backgroundImage: isDark
            ? `radial-gradient(rgba(${palette.highlightRgb}, 0.28) 1.3px, transparent 1.3px)`
            : `radial-gradient(rgba(${palette.accentRgb}, 0.34) 1.3px, transparent 1.3px)`,
          backgroundSize: '20px 20px',
        },
      }
    case 'slats':
      return {
        tone: isDark ? 'dark' : 'light',
        background: base,
        patternOverlay: {
          backgroundImage: isDark
            ? `repeating-linear-gradient(118deg, rgba(${palette.highlightRgb}, 0.09) 0px, rgba(${palette.highlightRgb}, 0.09) 24px, transparent 24px, transparent 58px)`
            : 'repeating-linear-gradient(118deg, rgba(255, 255, 255, 0.44) 0px, rgba(255, 255, 255, 0.44) 24px, transparent 24px, transparent 58px)',
        },
      }
    case 'wash':
      return {
        tone: isDark ? 'dark' : 'light',
        background: isDark
          ? `linear-gradient(135deg, ${palette.darkStart} 0%, ${palette.darkMid} 52%, ${palette.darkEnd} 100%)`
          : `radial-gradient(circle at 82% 20%, rgba(255, 255, 255, 0.72), transparent 50%), linear-gradient(135deg, ${palette.lightStart} 0%, ${palette.lightMid} 56%, ${palette.lightEnd} 100%)`,
      }
  }
}

export const REM_COVER_PRESETS: RemCoverPreset[] = [
  // Matches Color (6 — react dynamically to the document/folder iconColor + light/dark mode)
  {
    id: 'match-glow',
    label: 'Color Glow',
    category: 'Matches Color',
    tone: 'light',
    reactive: 'glow',
    background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 56%, #cbd5e1 100%)',
  },
  {
    id: 'match-mesh',
    label: 'Color Mesh',
    category: 'Matches Color',
    tone: 'light',
    reactive: 'mesh',
    background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 56%, #cbd5e1 100%)',
  },
  {
    id: 'match-grid',
    label: 'Color Grid',
    category: 'Matches Color',
    tone: 'light',
    reactive: 'grid',
    background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
  },
  {
    id: 'match-dots',
    label: 'Color Dots',
    category: 'Matches Color',
    tone: 'light',
    reactive: 'dots',
    background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
  },
  {
    id: 'match-slats',
    label: 'Color Slats',
    category: 'Matches Color',
    tone: 'light',
    reactive: 'slats',
    background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
  },
  {
    id: 'match-wash',
    label: 'Color Wash',
    category: 'Matches Color',
    tone: 'light',
    reactive: 'wash',
    background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 56%, #cbd5e1 100%)',
  },

  // Vivid (6 — Clear Day + restored original luminous gradients)
  {
    id: 'daylight',
    label: 'Clear Day',
    category: 'Vivid',
    tone: 'light',
    background:
      'radial-gradient(ellipse 75% 45% at 50% 100%, rgba(255, 251, 235, 0.75), transparent 70%), linear-gradient(180deg, #1d7cf2 0%, #48aef8 36%, #9cd8fc 68%, #dff3fe 88%, #fbfdff 100%)',
  },
  {
    id: 'golden-hour',
    label: 'Golden Hour',
    category: 'Vivid',
    tone: 'dark',
    background:
      'radial-gradient(ellipse 68% 30% at 50% 72%, rgba(253, 224, 71, 0.42), transparent 72%), linear-gradient(180deg, #171b42 0%, #4d2363 22%, #b82f53 43%, #ea580c 61%, #f59e0b 73%, #5c1614 86%, #180608 94%, #000000 100%)',
  },
  {
    id: 'aurora',
    label: 'Aurora',
    category: 'Vivid',
    tone: 'dark',
    background:
      'radial-gradient(circle at 18% 25%, rgba(52, 211, 153, 0.72), transparent 52%), radial-gradient(circle at 78% 20%, rgba(56, 189, 248, 0.65), transparent 48%), linear-gradient(135deg, #0f172a 0%, #1e293b 52%, #064e3b 100%)',
  },
  {
    id: 'twilight',
    label: 'Twilight',
    category: 'Vivid',
    tone: 'dark',
    background:
      'radial-gradient(circle at 82% 24%, rgba(244, 114, 182, 0.5), transparent 48%), linear-gradient(135deg, #1e1b4b 0%, #4c1d95 48%, #9d174d 100%)',
  },
  {
    id: 'deep-sea',
    label: 'Deep Sea',
    category: 'Vivid',
    tone: 'dark',
    background:
      'radial-gradient(circle at 25% 75%, rgba(34, 211, 238, 0.42), transparent 55%), linear-gradient(135deg, #020617 0%, #0f172a 38%, #155e75 100%)',
  },
  {
    id: 'pine-mist',
    label: 'Pine Mist',
    category: 'Vivid',
    tone: 'dark',
    background:
      'radial-gradient(circle at 72% 28%, rgba(167, 243, 208, 0.48), transparent 50%), linear-gradient(135deg, #052e16 0%, #14532d 46%, #0f766e 100%)',
  },

  // Mesh (6 — silky multi-point luminous color clouds)
  {
    id: 'glacier',
    label: 'Glacier',
    category: 'Mesh',
    tone: 'light',
    background:
      'radial-gradient(circle at 18% 22%, rgba(255, 255, 255, 0.72), transparent 46%), linear-gradient(135deg, #cbd5e1 0%, #93c5fd 48%, #3b82f6 100%)',
  },
  {
    id: 'coral-bloom',
    label: 'Coral Bloom',
    category: 'Mesh',
    tone: 'light',
    background:
      'radial-gradient(circle at 14% 26%, rgba(253, 186, 116, 0.78), transparent 48%), radial-gradient(circle at 52% 16%, rgba(251, 113, 133, 0.62), transparent 50%), radial-gradient(circle at 86% 74%, rgba(196, 181, 253, 0.68), transparent 52%), radial-gradient(circle at 28% 88%, rgba(254, 240, 138, 0.62), transparent 46%), linear-gradient(135deg, #fff7ed 0%, #ffe4e6 55%, #f5f3ff 100%)',
  },
  {
    id: 'cobalt-prism',
    label: 'Cobalt Prism',
    category: 'Mesh',
    tone: 'dark',
    background:
      'radial-gradient(circle at 16% 20%, rgba(34, 211, 238, 0.56), transparent 46%), radial-gradient(circle at 56% 78%, rgba(59, 130, 246, 0.65), transparent 52%), radial-gradient(circle at 88% 24%, rgba(167, 139, 250, 0.52), transparent 48%), linear-gradient(135deg, #0b1120 0%, #1e1b4b 54%, #172554 100%)',
  },
  {
    id: 'solar-flare',
    label: 'Solar Flare',
    category: 'Mesh',
    tone: 'light',
    background:
      'radial-gradient(circle at 22% 24%, rgba(254, 249, 195, 0.92), transparent 46%), radial-gradient(circle at 68% 30%, rgba(251, 191, 36, 0.85), transparent 52%), radial-gradient(circle at 86% 84%, rgba(245, 158, 11, 0.68), transparent 52%), linear-gradient(135deg, #fefce8 0%, #fef08a 46%, #fbbf24 100%)',
  },
  {
    id: 'velvet-berry',
    label: 'Velvet Berry',
    category: 'Mesh',
    tone: 'dark',
    background:
      'radial-gradient(circle at 18% 72%, rgba(244, 63, 94, 0.48), transparent 48%), radial-gradient(circle at 56% 18%, rgba(192, 38, 211, 0.46), transparent 50%), radial-gradient(circle at 86% 68%, rgba(251, 146, 60, 0.34), transparent 48%), linear-gradient(135deg, #1f0a1d 0%, #3b0764 52%, #4c0519 100%)',
  },
  {
    id: 'spring-glass',
    label: 'Spring Glass',
    category: 'Mesh',
    tone: 'light',
    background:
      'radial-gradient(circle at 18% 24%, rgba(110, 231, 183, 0.62), transparent 48%), radial-gradient(circle at 60% 20%, rgba(125, 211, 252, 0.66), transparent 50%), radial-gradient(circle at 86% 78%, rgba(196, 181, 253, 0.56), transparent 52%), linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 54%, #eef2ff 100%)',
  },

  // Studio (6 — crisp mathematical CSS grids, dots, slats & color bands)
  {
    id: 'blueprint-grid',
    label: 'Blueprint',
    category: 'Studio',
    tone: 'dark',
    background:
      'radial-gradient(circle at 82% 18%, rgba(125, 211, 252, 0.22), transparent 52%), linear-gradient(135deg, #0e4a80 0%, #103e6d 52%, #092c56 100%)',
    patternOverlay: {
      backgroundImage:
        'linear-gradient(rgba(255, 255, 255, 0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.16) 1px, transparent 1px), linear-gradient(rgba(255, 255, 255, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.06) 1px, transparent 1px)',
      backgroundSize: '80px 80px, 80px 80px, 20px 20px, 20px 20px',
    },
  },
  {
    id: 'dot-paper',
    label: 'Dot Matrix',
    category: 'Studio',
    tone: 'light',
    background: 'linear-gradient(135deg, #f8f6f2 0%, #efeae1 100%)',
    patternOverlay: {
      backgroundImage: 'radial-gradient(rgba(24, 24, 27, 0.22) 1.25px, transparent 1.25px)',
      backgroundSize: '20px 20px',
    },
  },
  {
    id: 'obsidian-grid',
    label: 'Dark Grid',
    category: 'Studio',
    tone: 'dark',
    background:
      'radial-gradient(ellipse at 50% 0%, rgba(99, 102, 241, 0.28), transparent 58%), radial-gradient(ellipse at 82% 100%, rgba(34, 211, 238, 0.16), transparent 52%), linear-gradient(180deg, #0b0d14 0%, #090b10 100%)',
    patternOverlay: {
      backgroundImage:
        'linear-gradient(rgba(255, 255, 255, 0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.08) 1px, transparent 1px)',
      backgroundSize: '28px 28px',
    },
  },
  {
    id: 'window-light',
    label: 'Sunlit Slats',
    category: 'Studio',
    tone: 'light',
    background: 'linear-gradient(135deg, #fcf5e9 0%, #f1e1c8 56%, #e7d1b2 100%)',
    patternOverlay: {
      backgroundImage:
        'repeating-linear-gradient(118deg, rgba(255, 255, 255, 0.42) 0px, rgba(255, 255, 255, 0.42) 26px, transparent 26px, transparent 62px)',
    },
  },
  {
    id: 'emerald-grid',
    label: 'Emerald Grid',
    category: 'Studio',
    tone: 'dark',
    background:
      'radial-gradient(circle at 18% 20%, rgba(52, 211, 153, 0.26), transparent 50%), radial-gradient(circle at 86% 80%, rgba(20, 184, 166, 0.22), transparent 52%), linear-gradient(135deg, #04281f 0%, #063d2f 52%, #05261f 100%)',
    patternOverlay: {
      backgroundImage:
        'linear-gradient(rgba(167, 243, 208, 0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(167, 243, 208, 0.12) 1px, transparent 1px)',
      backgroundSize: '32px 32px',
    },
  },
  {
    id: 'bauhaus-bands',
    label: 'Color Bands',
    category: 'Studio',
    tone: 'light',
    background:
      'linear-gradient(115deg, #f5efe3 0%, #f5efe3 24%, #e07a5f 24%, #e07a5f 42%, #f2cc8f 42%, #f2cc8f 58%, #3d5a80 58%, #3d5a80 76%, #f5efe3 76%, #f5efe3 100%)',
  },

  // Solids (6 — rich tonal fields with gentle directional studio sheen)
  {
    id: 'warm-dune',
    label: 'Warm Dune',
    category: 'Solids',
    tone: 'dark',
    background:
      'radial-gradient(circle at 76% 24%, rgba(254, 243, 199, 0.52), transparent 48%), linear-gradient(135deg, #92400e 0%, #c8640b 44%, #eb9619 78%, #fcd34d 100%)',
  },
  {
    id: 'crimson-silk',
    label: 'Crimson',
    category: 'Solids',
    tone: 'dark',
    background:
      'radial-gradient(circle at 76% 18%, rgba(254, 202, 202, 0.28), transparent 48%), linear-gradient(135deg, #7f1d1d 0%, #b91c1c 52%, #dc2626 100%)',
  },
  {
    id: 'cobalt-ink',
    label: 'Cobalt',
    category: 'Solids',
    tone: 'dark',
    background:
      'radial-gradient(circle at 24% 20%, rgba(147, 197, 253, 0.34), transparent 50%), linear-gradient(135deg, #172554 0%, #1d4ed8 54%, #2563eb 100%)',
  },
  {
    id: 'sage-wash',
    label: 'Eucalyptus',
    category: 'Solids',
    tone: 'light',
    background:
      'radial-gradient(circle at 20% 20%, rgba(255, 255, 255, 0.72), transparent 50%), linear-gradient(135deg, #ecfdf5 0%, #d1fae5 52%, #a7f3d0 100%)',
  },
  {
    id: 'blush-paper',
    label: 'Soft Rose',
    category: 'Solids',
    tone: 'light',
    background:
      'radial-gradient(circle at 80% 22%, rgba(255, 255, 255, 0.72), transparent 50%), linear-gradient(135deg, #fff1f2 0%, #ffe4e6 52%, #fecdd3 100%)',
  },
  {
    id: 'obsidian',
    label: 'Obsidian',
    category: 'Solids',
    tone: 'dark',
    background:
      'radial-gradient(circle at 75% 22%, rgba(148, 163, 184, 0.25), transparent 50%), linear-gradient(135deg, #09090b 0%, #18181b 50%, #3f3f46 100%)',
  },
]

export const REM_COVER_PAIRS: RemCoverPair[] = [
  {
    id: 'day-sunset',
    label: 'Day & Sunset',
    lightId: 'daylight',
    darkId: 'golden-hour',
  },
  {
    id: 'glacier-aurora',
    label: 'Glacier & Aurora',
    lightId: 'glacier',
    darkId: 'aurora',
  },
  {
    id: 'dawn-twilight',
    label: 'Dawn & Twilight',
    lightId: 'coral-bloom',
    darkId: 'twilight',
  },
  {
    id: 'lagoon-ocean',
    label: 'Lagoon & Deep Sea',
    lightId: 'spring-glass',
    darkId: 'deep-sea',
  },
  {
    id: 'sage-pine',
    label: 'Eucalyptus & Pine',
    lightId: 'sage-wash',
    darkId: 'pine-mist',
  },
  {
    id: 'paper-dark-grid',
    label: 'Paper & Dark Grid',
    lightId: 'dot-paper',
    darkId: 'obsidian-grid',
  },
]

const PRESET_BY_ID = new Map(REM_COVER_PRESETS.map((preset) => [preset.id, preset]))

const LEGACY_PRESET_ALIASES: Record<string, string> = {
  // First collection
  mountains: 'glacier',
  dunes: 'warm-dune',
  waves: 'deep-sea',
  topo: 'emerald-grid',
  cosmos: 'obsidian-grid',
  hills: 'spring-glass',
  // Second collection
  'warm-paper': 'dot-paper',
  'chalk-sage': 'sage-wash',
  'terracotta-clay': 'warm-dune',
  'nordic-slate': 'glacier',
  'deep-ink': 'obsidian',
  espresso: 'warm-dune',
  'morning-fog': 'daylight',
  'apricot-dusk': 'coral-bloom',
  'sage-linen': 'sage-wash',
  'midnight-tide': 'deep-sea',
  'velvet-plum': 'velvet-berry',
  'cedar-night': 'pine-mist',
  'swiss-grid': 'dot-paper',
  'dark-blueprint': 'blueprint-grid',
  'bauhaus-arcs': 'bauhaus-bands',
  monolith: 'obsidian',
  'ribbon-folds': 'window-light',
  'kinetic-lines': 'emerald-grid',
  'sunlit-blinds': 'window-light',
  'moonlit-blinds': 'obsidian-grid',
  risograph: 'bauhaus-bands',
  'botanical-shadow': 'sage-wash',
  'zen-sand': 'dot-paper',
  'star-chart': 'cobalt-prism',
  // Third collection
  'ukiyo-wave': 'deep-sea',
  'desert-mesa': 'golden-hour',
  'kyoto-dusk': 'twilight',
  'bauhaus-bold': 'bauhaus-bands',
  'stained-glass': 'velvet-berry',
  'gilded-flora': 'pine-mist',
  alpenglow: 'twilight',
  'solar-eclipse': 'golden-hour',
  'nordic-aurora': 'aurora',
  'golden-horizon': 'golden-hour',
  'emerald-fjord': 'pine-mist',
  'spring-sky': 'daylight',
  'prism-silk': 'coral-bloom',
  'liquid-chrome': 'obsidian',
  'molten-amber': 'warm-dune',
  'cobalt-wave': 'cobalt-prism',
  'jade-silk': 'emerald-grid',
  'rose-velvet': 'velvet-berry',
  terrazzo: 'dot-paper',
  'blueprint-arch': 'blueprint-grid',
  'retro-grid': 'twilight',
  astrolabe: 'obsidian-grid',
  'riso-print': 'bauhaus-bands',
  'topo-emerald': 'emerald-grid',
}

export function getCoverPresetById(id: string): RemCoverPreset | null {
  return PRESET_BY_ID.get(id) ?? null
}

export function makeCoverPresetSrc(presetId: string): string {
  return `${COVER_PRESET_PREFIX}${presetId}`
}

export function parseCoverPresetId(src: string): string | null {
  const trimmed = src.trim()
  if (!trimmed.startsWith(COVER_PRESET_PREFIX)) return null
  const rawId = trimmed.slice(COVER_PRESET_PREFIX.length)
  if (PRESET_BY_ID.has(rawId)) return rawId
  const aliased = LEGACY_PRESET_ALIASES[rawId]
  return aliased && PRESET_BY_ID.has(aliased) ? aliased : null
}

export function isCoverPresetSrc(src: string): boolean {
  return parseCoverPresetId(src) !== null
}

export function getCoverPresetForSrc(src: string): RemCoverPreset | null {
  const id = parseCoverPresetId(src)
  return id ? (PRESET_BY_ID.get(id) ?? null) : null
}

export function pickRandomCoverPreset(
  excludeId?: string | null,
): RemCoverPreset {
  const pool =
    excludeId && REM_COVER_PRESETS.length > 1
      ? REM_COVER_PRESETS.filter((p) => p.id !== excludeId)
      : REM_COVER_PRESETS
  const idx = Math.floor(Math.random() * pool.length)
  return pool[idx] ?? REM_COVER_PRESETS[0]!
}

export function isExternalCoverUrl(src: string): boolean {
  const lower = src.trim().toLowerCase()
  return lower.startsWith('https://') || lower.startsWith('http://')
}

export function isValidCoverSrc(src: string): boolean {
  return isCoverPresetSrc(src) || isSafeImageUrl(src)
}

export function clampCoverPositionY(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_COVER_POSITION_Y
  }
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function hasSeparateDarkCover(
  cover: RemCover | null | undefined,
): boolean {
  return Boolean(cover?.darkSrc && cover.darkSrc !== cover.src)
}

export function resolveCoverForScheme(
  cover: RemCover,
  scheme: 'light' | 'dark',
): { src: string; positionY: number; isDarkOverride: boolean } {
  if (scheme === 'dark' && cover.darkSrc) {
    return {
      src: cover.darkSrc,
      positionY: clampCoverPositionY(cover.darkPositionY),
      isDarkOverride: true,
    }
  }
  return {
    src: cover.src,
    positionY: clampCoverPositionY(cover.positionY),
    isDarkOverride: false,
  }
}

export function updateCoverPositionForScheme(
  cover: RemCover,
  scheme: 'light' | 'dark',
  positionY: number,
): RemCover {
  const clamped = clampCoverPositionY(positionY)
  if (scheme === 'dark' && cover.darkSrc) {
    return {
      ...cover,
      darkPositionY: clamped,
    }
  }
  return {
    ...cover,
    positionY: clamped,
  }
}

export function applyCoverForTarget(
  current: RemCover | null | undefined,
  target: RemCoverTarget,
  next: { src: string; positionY?: number },
): RemCover {
  const pos = clampCoverPositionY(next.positionY)

  if (target === 'both') {
    return {
      src: next.src,
      positionY: pos,
    }
  }

  if (target === 'light') {
    const darkSrc = current?.darkSrc ?? current?.src ?? null
    const darkPositionY = current?.darkSrc
      ? clampCoverPositionY(current.darkPositionY)
      : current
        ? clampCoverPositionY(current.positionY)
        : null

    if (darkSrc && darkSrc !== next.src) {
      return {
        src: next.src,
        positionY: pos,
        darkSrc,
        darkPositionY: darkPositionY ?? DEFAULT_COVER_POSITION_Y,
      }
    }
    return {
      src: next.src,
      positionY: pos,
    }
  }

  // target === 'dark'
  const lightSrc = current?.src ?? next.src
  const lightPos = current ? clampCoverPositionY(current.positionY) : pos
  if (next.src !== lightSrc) {
    return {
      src: lightSrc,
      positionY: lightPos,
      darkSrc: next.src,
      darkPositionY: pos,
    }
  }
  return {
    src: lightSrc,
    positionY: lightPos,
  }
}

export function normalizeRemCover(raw: unknown): RemCover | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null
  }
  const obj = raw as {
    src?: unknown
    positionY?: unknown
    darkSrc?: unknown
    darkPositionY?: unknown
  }
  if (typeof obj.src !== 'string') return null
  const trimmed = obj.src.trim()
  if (!trimmed || !isValidCoverSrc(trimmed)) return null

  const normalized: RemCover = {
    src: trimmed,
    positionY: clampCoverPositionY(
      typeof obj.positionY === 'number' ? obj.positionY : undefined,
    ),
  }

  if (typeof obj.darkSrc === 'string') {
    const trimmedDark = obj.darkSrc.trim()
    if (trimmedDark && isValidCoverSrc(trimmedDark)) {
      normalized.darkSrc = trimmedDark
      normalized.darkPositionY = clampCoverPositionY(
        typeof obj.darkPositionY === 'number' ? obj.darkPositionY : undefined,
      )
    }
  }

  return normalized
}

export function computeRepositionedY(
  startY: number,
  deltaPx: number,
  containerHeightPx: number,
): number {
  if (containerHeightPx <= 0 || !Number.isFinite(containerHeightPx)) {
    return clampCoverPositionY(startY)
  }
  return clampCoverPositionY(startY - (deltaPx / containerHeightPx) * 100)
}
