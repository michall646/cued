import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, ListTree, X } from 'lucide-react'
import { TodoStatusGlyph } from '@/components/editor/TodoStatusControls'
import {
  extractDocumentOutline,
  extractDocumentTodos,
  type OutlineHeadingItem,
  type OutlineTodoItem,
} from '@/lib/documentOutline'
import { TODO_STATUS_META } from '@/lib/markdownParser'
import { cn } from '@/lib/utils'
import type { Rem } from '@/types/domain'

interface DocumentOutlineProps {
  allRems: Rem[]
  rootRemId: string
  variant?: 'rail' | 'inline'
  onJumpToHeading: (item: OutlineHeadingItem) => void
  onJumpToTodo?: (item: OutlineTodoItem) => void
  onCycleTodo?: (item: OutlineTodoItem) => void
  onClose?: () => void
}

export function DocumentOutline({
  allRems,
  rootRemId,
  variant = 'rail',
  onJumpToHeading,
  onJumpToTodo,
  onCycleTodo,
  onClose,
}: DocumentOutlineProps) {
  const headings = useMemo(
    () => extractDocumentOutline(allRems, rootRemId),
    [allRems, rootRemId],
  )
  const todoSummary = useMemo(
    () => extractDocumentTodos(allRems, rootRemId),
    [allRems, rootRemId],
  )
  const [todosExpanded, setTodosExpanded] = useState(true)
  const [openOnly, setOpenOnly] = useState(false)

  const hasTodos = todoSummary.items.length > 0
  const openCount = todoSummary.todo + todoSummary.inProgress
  const closedCount = todoSummary.done + todoSummary.cancelled
  const showFilter = openCount > 0 && closedCount > 0
  const effectiveOpenOnly = openOnly && showFilter
  const visibleTodos = effectiveOpenOnly
    ? todoSummary.items.filter(
        (item) => item.status === 'todo' || item.status === 'in_progress',
      )
    : todoSummary.items

  const donePct =
    todoSummary.activeTotal > 0
      ? (todoSummary.done / todoSummary.activeTotal) * 100
      : 0
  const inProgressPct =
    todoSummary.activeTotal > 0
      ? (todoSummary.inProgress / todoSummary.activeTotal) * 100
      : 0

  const summaryParts: string[] = []
  if (todoSummary.activeTotal === 0) {
    summaryParts.push(`${todoSummary.cancelled} cancelled`)
  } else if (todoSummary.done === todoSummary.activeTotal) {
    summaryParts.push('All done')
  } else {
    if (todoSummary.inProgress > 0) {
      summaryParts.push(`${todoSummary.inProgress} in progress`)
    }
    if (todoSummary.todo > 0) {
      summaryParts.push(`${todoSummary.todo} to do`)
    }
    if (todoSummary.cancelled > 0) {
      summaryParts.push(`${todoSummary.cancelled} cancelled`)
    }
  }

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

      {hasTodos && (
        <section
          data-testid="outline-todo-overview"
          aria-label="To-do overview"
          className="pt-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              aria-expanded={todosExpanded}
              onClick={() => setTodosExpanded((prev) => !prev)}
              className="flex items-center gap-1 min-w-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {todosExpanded ? (
                <ChevronDown className="size-3 shrink-0" />
              ) : (
                <ChevronRight className="size-3 shrink-0" />
              )}
              <span>To-dos</span>
              <span
                data-outline-todo-count={
                  todoSummary.activeTotal > 0
                    ? `${todoSummary.done}/${todoSummary.activeTotal}`
                    : `${todoSummary.cancelled}-skipped`
                }
                className={cn(
                  'ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium font-mono tabular-nums normal-case tracking-normal leading-none',
                  todoSummary.activeTotal === 0
                    ? 'bg-muted text-muted-foreground'
                    : todoSummary.done === todoSummary.activeTotal
                      ? 'bg-success/15 text-success'
                      : todoSummary.inProgress > 0
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground',
                )}
              >
                {todoSummary.activeTotal > 0
                  ? `${todoSummary.done}/${todoSummary.activeTotal}`
                  : `${todoSummary.cancelled} skipped`}
              </span>
            </button>

            {showFilter && (
              <button
                type="button"
                data-outline-todo-filter=""
                aria-pressed={effectiveOpenOnly}
                onClick={() => setOpenOnly((prev) => !prev)}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors cursor-pointer shrink-0',
                  effectiveOpenOnly
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                Open
              </button>
            )}
          </div>

          {todoSummary.activeTotal > 0 && (
            <div
              data-outline-todo-bar=""
              className="h-1 w-full rounded-full bg-muted overflow-hidden flex"
            >
              {donePct > 0 && (
                <span
                  style={{ width: `${donePct}%` }}
                  className="h-full bg-primary transition-all duration-200"
                />
              )}
              {inProgressPct > 0 && (
                <span
                  style={{ width: `${inProgressPct}%` }}
                  className="h-full bg-primary/35 transition-all duration-200"
                />
              )}
            </div>
          )}

          {summaryParts.length > 0 && (
            <p className="text-[11px] text-muted-foreground leading-tight">
              {summaryParts.join(' · ')}
            </p>
          )}

          {todosExpanded && (
            <nav
              aria-label="Document to-dos"
              className={cn(
                'space-y-0.5 pt-0.5',
                variant === 'rail' && 'max-h-56 overflow-y-auto pr-0.5',
              )}
            >
              {visibleTodos.map((item) => {
                const meta = TODO_STATUS_META[item.status]
                return (
                  <div
                    key={item.remId}
                    data-outline-todo-item={item.remId}
                    style={{
                      paddingLeft: `${Math.min(item.depth, 2) * 10 + 4}px`,
                    }}
                    className="flex items-center gap-1.5 rounded-md py-1 pr-1.5 transition-colors hover:bg-accent/70"
                  >
                    {onCycleTodo ? (
                      <button
                        type="button"
                        data-outline-todo-toggle={item.remId}
                        aria-label={`${meta.label}: ${item.text} — ${meta.ariaAction}`}
                        title={`${meta.label} (${meta.ariaAction})`}
                        onClick={(e) => {
                          e.stopPropagation()
                          onCycleTodo(item)
                        }}
                        className="group/todo flex items-center justify-center rounded cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <TodoStatusGlyph status={item.status} size="sm" />
                      </button>
                    ) : (
                      <span className="shrink-0">
                        <TodoStatusGlyph status={item.status} size="sm" />
                      </span>
                    )}
                    <button
                      type="button"
                      data-outline-todo-jump={item.remId}
                      onClick={() => onJumpToTodo?.(item)}
                      title={item.text}
                      className={cn(
                        'min-w-0 flex-1 truncate text-left text-xs transition-colors cursor-pointer',
                        item.status === 'done' &&
                          'line-through text-muted-foreground',
                        item.status === 'cancelled' &&
                          'line-through text-muted-foreground/70 decoration-muted-foreground/50',
                        item.status === 'in_progress' &&
                          'font-medium text-foreground',
                        item.status === 'todo' && 'text-foreground/90',
                      )}
                    >
                      {item.text}
                    </button>
                  </div>
                )
              })}
            </nav>
          )}
        </section>
      )}

      {!hasTodos && headings.length === 0 ? (
        <p className="pt-2.5 text-xs text-muted-foreground">
          Add headings (<code className="rounded bg-muted px-1">#</code>,{' '}
          <code className="rounded bg-muted px-1">##</code>,{' '}
          <code className="rounded bg-muted px-1">###</code>) to jump around
          long notes.
        </p>
      ) : headings.length > 0 ? (
        <div
          className={cn(
            hasTodos && 'border-t border-border/60 pt-2.5 mt-2.5',
          )}
        >
          {hasTodos && (
            <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Headings
            </div>
          )}
          <nav className={cn('space-y-0.5', !hasTodos && 'pt-2')}>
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
        </div>
      ) : null}
    </aside>
  )
}
