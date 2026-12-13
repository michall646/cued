import type { FlashcardsTab } from '@/components/FlashcardsHome'
import type { ShareLinkTarget } from '@/lib/share/types'

export type HashRoute =
  | { kind: 'rem'; remId: string }
  | { kind: 'flashcards'; tab: FlashcardsTab }
  | { kind: 'exam'; tab: 'scheduler' | 'quiz' }
  | { kind: 'share'; target: ShareLinkTarget }

const VALID_FLASHCARDS_TABS = new Set<FlashcardsTab>([
  'overview',
  'statistics',
  'decks',
  'exams',
  'cards',
])

export function parseHashRoute(hash: string): HashRoute | null {
  const cleaned = hash.replace(/^#/, '').replace(/^\/+/, '').trim()
  if (!cleaned) return null
  const qIdx = cleaned.indexOf('?')
  const pathPart = qIdx >= 0 ? cleaned.slice(0, qIdx) : cleaned
  const queryPart = qIdx >= 0 ? cleaned.slice(qIdx + 1) : ''
  const parts = pathPart.split('/')
  const head = parts[0]

  if ((head === 'note' || head === 'rem') && parts[1]) {
    try {
      const remId = decodeURIComponent(parts.slice(1).join('/'))
      return remId ? { kind: 'rem', remId } : null
    } catch {
      return null
    }
  }

  if (head === 'flashcards') {
    const rawTab = parts[1] as FlashcardsTab | undefined
    const tab =
      rawTab && VALID_FLASHCARDS_TABS.has(rawTab) ? rawTab : 'overview'
    return { kind: 'flashcards', tab }
  }

  if (head === 'exam') {
    const tab = parts[1] === 'quiz' ? 'quiz' : 'scheduler'
    return { kind: 'exam', tab }
  }

  if (head === 'share') {
    const transport = parts[1]
    if (transport === 'inline' && parts[2] && parts.length === 3) {
      const data = parts[2].trim()
      return data ? { kind: 'share', target: { transport: 'inline', data } } : null
    }

    if (transport === 'gh' && parts[2] && parts[3] && parts[4]) {
      try {
        const owner = decodeURIComponent(parts[2]).trim()
        const repo = decodeURIComponent(parts[3]).trim()
        const shareId = decodeURIComponent(parts[4]).trim()
        const params = new URLSearchParams(queryPart)
        const key = params.get('k')?.trim() ?? ''
        const branch = params.get('b')?.trim() || 'main'
        const directory =
          params.get('d')?.trim().replace(/^\/+|\/+$/g, '') || 'shares'
        if (!owner || !repo || !shareId || !key) return null
        return {
          kind: 'share',
          target: {
            transport: 'github',
            owner,
            repo,
            branch,
            directory,
            shareId,
            key,
          },
        }
      } catch {
        return null
      }
    }

    if (transport === 'url') {
      const params = new URLSearchParams(queryPart)
      const url = params.get('u')?.trim() ?? ''
      const key = params.get('k')?.trim() ?? ''
      if (!url || !key) return null
      return {
        kind: 'share',
        target: { transport: 'url', url, key },
      }
    }

    return null
  }

  return null
}

export function formatHashRoute(route: HashRoute): string {
  if (route.kind === 'rem') {
    return `#/note/${encodeURIComponent(route.remId)}`
  }
  if (route.kind === 'flashcards') {
    return route.tab === 'overview'
      ? '#/flashcards'
      : `#/flashcards/${route.tab}`
  }
  if (route.kind === 'share') {
    const { target } = route
    if (target.transport === 'inline') {
      return `#/share/inline/${target.data}`
    }
    if (target.transport === 'github') {
      const params = new URLSearchParams()
      params.set('k', target.key)
      if (target.branch && target.branch !== 'main') {
        params.set('b', target.branch)
      }
      const dir = target.directory.trim().replace(/^\/+|\/+$/g, '')
      if (dir && dir !== 'shares') {
        params.set('d', dir)
      }
      return `#/share/gh/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/${encodeURIComponent(target.shareId)}?${params.toString()}`
    }
    const params = new URLSearchParams()
    params.set('u', target.url)
    params.set('k', target.key)
    return `#/share/url?${params.toString()}`
  }
  return route.tab === 'quiz' ? '#/exam/quiz' : '#/exam'
}

export function buildShareAppUrl(target: ShareLinkTarget): string {
  const hash = formatHashRoute({ kind: 'share', target })
  if (typeof window === 'undefined') return hash
  return `${window.location.origin}${window.location.pathname}${hash}`
}
