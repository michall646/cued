import { useMemo } from 'react'
import { ListTree, X } from 'lucide-react'
import {
  extractDocumentOutline,
  type OutlineHeadingItem,
} from '@/lib/documentOutline'
import { cn } from '@/lib/utils'
import type { Rem } from '@/types/domain'

interface DocumentOutlineProps {
  allRems: Rem[]
  rootRemId: string
  variant?: 'rail' | 'inline'
  onJumpToHeading: (item: OutlineHeadingItem) => void
  onClose?: () => void
}

export function DocumentOutline({
  allRems,
  rootRemId,
  variant = 'rail',
  onJumpToHeading,
  onClose,
}: DocumentOutlineProps) {
  const headings = useMemo(
    () => extractDocumentOutline(allRems, rootRemId),
    [allRems, rootRemId],
  )

  return (
    <aside
      data-testid="doc-outline-panel"
      aria-label="Document outline"
      className={cn(
        variant === 'rail'
          ? 'w-56 shrink-0 border-l bg-background/60 p-3 overflow-y-auto'
          : 'rounded-xl border bg-card/50 p-3 space-y-2',
      )}
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <ListTree className="size-3.5" />
          <span>Outline</span>
        </div>
        {onClose && (
          <button
            type="button"
            aria-label="Close outline"
            onClick={onClose}
            className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {headings.length === 0 ? (
        <p className="pt-2.5 text-xs text-muted-foreground">
          Add headings (<code className="rounded bg-muted px-1">#</code>,{' '}
          <code className="rounded bg-muted px-1">##</code>,{' '}
          <code className="rounded bg-muted px-1">###</code>) to jump around
          long notes.
        </p>
      ) : (
        <nav className="pt-2 space-y-0.5">
          {headings.map((item) => (
            <button
              key={item.remId}
              type="button"
              data-outline-item={item.remId}
              onClick={() => onJumpToHeading(item)}
              style={{
                paddingLeft: `${(item.level - 1) * 12 + 8}px`,
              }}
              className={cn(
                'w-full rounded-md py-1.5 pr-2 text-left text-xs transition-colors hover:bg-accent hover:text-foreground cursor-pointer truncate block',
                item.level === 1
                  ? 'font-semibold text-foreground'
                  : item.level === 2
                    ? 'font-medium text-foreground/90'
                    : 'text-muted-foreground',
              )}
              title={item.text}
            >
              {item.text}
            </button>
          ))}
        </nav>
      )}
    </aside>
  )
}
