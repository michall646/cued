import { useMemo } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { FormattedText } from '@/components/FormattedText'
import {
  buildClozeSegments,
  extractCardDelimiter,
  parseClozeCards,
} from '@/lib/cardParser'
import { stripBlockPrefix } from '@/lib/markdownParser'
import { sortRems } from '@/lib/tree'
import { cn } from '@/lib/utils'
import type { Rem } from '@/types/domain'

interface ReviewContextPeekProps {
  allRems: Rem[]
  remId: string
  revealed: boolean
  onOpenRem?: (id: string) => void
}

function maskCurrentBulletPreview(content: string): string {
  const clozeCards = parseClozeCards(content)
  if (clozeCards.length > 0) {
    const segs = buildClozeSegments(content, clozeCards[0]!.clozeIndex ?? 1)
    return segs
      .map((s) => (s.kind === 'slot' ? (s.hint ? `[${s.hint}]` : '[...]') : s.text))
      .join('')
  }
  const delim = extractCardDelimiter(content)
  if (delim) {
    return `${delim.left} ···`
  }
  return content
}

export function ReviewContextPeek({
  allRems,
  remId,
  revealed,
  onOpenRem,
}: ReviewContextPeekProps) {
  const { parentRem, siblings, currentIndex } = useMemo(() => {
    const active = allRems.filter((r) => r.deletedAt === null)
    const byId = new Map(active.map((r) => [r.id, r]))
    const current = byId.get(remId)
    if (!current) {
      return { parentRem: null, siblings: [] as Rem[], currentIndex: -1 }
    }
    const parent = current.parentId ? byId.get(current.parentId) ?? null : null
    const allSiblings = sortRems(
      active.filter(
        (r) => r.parentId === current.parentId && r.type === 'bullet',
      ),
    )
    const idx = allSiblings.findIndex((r) => r.id === remId)
    const start = Math.max(0, idx - 3)
    const end = Math.min(allSiblings.length, idx + 4)
    return {
      parentRem: parent,
      siblings: allSiblings.slice(start, end),
      currentIndex: idx - start,
    }
  }, [allRems, remId])

  if (siblings.length === 0) return null

  return (
    <div
      data-testid="review-context-peek"
      className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2.5 space-y-2 text-xs study-reveal-enter"
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
        <span className="truncate">
          {parentRem
            ? `In: ${stripBlockPrefix(parentRem.content) || 'Untitled'}`
            : 'Surrounding context'}
        </span>
        {onOpenRem && (
          <button
            type="button"
            onClick={() => onOpenRem(remId)}
            className="inline-flex items-center gap-0.5 hover:text-foreground cursor-pointer shrink-0"
          >
            <span>Open note</span>
            <ArrowUpRight className="size-3" />
          </button>
        )}
      </div>

      <ul className="space-y-1 border-l border-border/70 pl-2.5">
        {siblings.map((sib, idx) => {
          const isCurrent = idx === currentIndex
          const display = isCurrent && !revealed
            ? maskCurrentBulletPreview(sib.content)
            : sib.content
          return (
            <li
              key={sib.id}
              data-context-current={isCurrent ? 'true' : undefined}
              className={cn(
                'flex items-start gap-2 rounded px-1.5 py-0.5 leading-snug',
                isCurrent
                  ? 'bg-primary/10 text-foreground font-medium'
                  : 'text-muted-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-[0.45em] size-1.5 rounded-full shrink-0',
                  isCurrent ? 'bg-primary' : 'bg-muted-foreground/50',
                )}
              />
              <span className="min-w-0 flex-1 break-words">
                <FormattedText
                  text={stripBlockPrefix(display) || 'Empty bullet'}
                  interactive={false}
                  compact
                />
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
