import { useMemo } from 'react'
import { ArrowUpRight, Columns2, Hash, Layers } from 'lucide-react'
import { FloatingPortal } from '@/components/FloatingPortal'
import { FormattedText } from '@/components/FormattedText'
import { RemIcon } from '@/components/RemIcon'
import { rectFromDOMRect, type RectLike } from '@/lib/floatingPosition'
import { stripBlockPrefix } from '@/lib/markdownParser'
import { buildBreadcrumbs, getActiveChildren } from '@/lib/tree'
import { useFloatingPosition } from '@/lib/useFloatingPosition'
import type { Card, Rem } from '@/types/domain'

interface WikiLinkHoverPreviewProps {
  target: Rem
  allRems: Rem[]
  cardsByRem: Map<string, Card[]>
  anchorRect: DOMRect | RectLike
  onMouseEnter: () => void
  onMouseLeave: () => void
  onOpen: () => void
  onOpenInSplit?: (remId: string) => void
}

export function WikiLinkHoverPreview({
  target,
  allRems,
  cardsByRem,
  anchorRect,
  onMouseEnter,
  onMouseLeave,
  onOpen,
  onOpenInSplit,
}: WikiLinkHoverPreviewProps) {
  const { floatingRef, style } = useFloatingPosition({
    open: true,
    anchorRect: rectFromDOMRect(anchorRect),
    preferredPlacement: 'bottom',
    align: 'start',
    offset: 6,
    margin: 10,
    fallbackWidth: 320,
    fallbackHeight: 240,
  })

  const remById = useMemo(
    () => new Map(allRems.map((r) => [r.id, r])),
    [allRems],
  )

  const breadcrumb = useMemo(() => {
    const trail = buildBreadcrumbs(allRems, target.id).slice(0, -1)
    return trail.map((r) => stripBlockPrefix(r.content) || 'Untitled').join(' / ')
  }, [allRems, target.id])

  const childBullets = useMemo(
    () =>
      getActiveChildren(allRems, target.id)
        .filter((r) => r.type === 'bullet' && r.content.trim().length > 0)
        .slice(0, 6),
    [allRems, target.id],
  )

  const cardCount = useMemo(() => {
    let total = (cardsByRem.get(target.id) ?? []).filter(
      (c) => c.deletedAt === null,
    ).length
    for (const child of getActiveChildren(allRems, target.id)) {
      total += (cardsByRem.get(child.id) ?? []).filter(
        (c) => c.deletedAt === null,
      ).length
    }
    return total
  }, [allRems, cardsByRem, target.id])

  return (
    <FloatingPortal>
      <div
        ref={floatingRef}
        data-testid="wikilink-hover-preview"
        style={style}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        className="z-50 w-[min(20rem,calc(100vw-20px))] rounded-xl border bg-popover p-3 text-popover-foreground shadow-2xl space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            {breadcrumb && (
              <div className="text-[11px] text-muted-foreground truncate">
                {breadcrumb}
              </div>
            )}
            <div className="flex items-center gap-1.5 min-w-0">
              {target.type === 'document' || target.type === 'folder' ? (
                <RemIcon rem={target} className="size-4 shrink-0" />
              ) : (
                <Hash className="size-3.5 text-muted-foreground shrink-0" />
              )}
              <span className="text-sm font-semibold truncate">
                {stripBlockPrefix(target.content) || 'Untitled'}
              </span>
            </div>
            {target.aliases && target.aliases.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {target.aliases.map((alias) => (
                  <span
                    key={alias}
                    className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                  >
                    {alias}
                  </span>
                ))}
              </div>
            )}
          </div>
          {cardCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary shrink-0 tabular-nums">
              <Layers className="size-2.5" />
              {cardCount}
            </span>
          )}
        </div>

        {childBullets.length > 0 ? (
          <ul className="space-y-1 border-t pt-2 text-xs text-foreground/90">
            {childBullets.map((child) => (
              <li key={child.id} className="flex items-start gap-1.5 min-w-0">
                <span className="mt-[0.45em] size-1.5 rounded-full bg-muted-foreground/60 shrink-0" />
                <span className="min-w-0 flex-1 truncate">
                  <FormattedText
                    text={stripBlockPrefix(child.content)}
                    interactive={false}
                    compact
                    remById={remById}
                  />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t pt-2 text-[11px] text-muted-foreground italic">
            No nested bullets yet
          </p>
        )}

        <div className="flex items-center justify-end gap-1.5 border-t pt-2">
          {onOpenInSplit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onOpenInSplit(target.id)
              }}
              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium hover:bg-accent transition-colors cursor-pointer"
            >
              <Columns2 className="size-3" />
              <span>Open in Split</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpen()
            }}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
          >
            <span>Open</span>
            <ArrowUpRight className="size-3" />
          </button>
        </div>
      </div>
    </FloatingPortal>
  )
}
