import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Filter,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react'
import { FormattedText } from '@/components/FormattedText'
import { useEditorHost } from '@/components/editor/useEditorHost'
import {
  createRem,
  indentRem,
  outdentRem,
  softDeleteRem,
  updatePortalConfig,
  updateRemContent,
} from '@/db/remRepository'
import { buildSortedActiveChildrenMap } from '@/lib/tree'
import { cn } from '@/lib/utils'
import type { Rem } from '@/types/domain'

interface LivePortalViewProps {
  portalRem: Rem | null
  target: Rem
  onRemovePortal: () => void
}

interface PortalRowProps {
  rem: Rem
  childrenByParent: Map<string | null, Rem[]>
  remById: Map<string, Rem>
  depth: number
  visited: Set<string>
  editingId: string | null
  draftText: string
  onStartEdit: (rem: Rem) => void
  onChangeDraft: (text: string) => void
  onCommitEdit: (rem: Rem, createSiblingAfter?: boolean) => Promise<void>
  onCancelEdit: () => void
  onIndent: (rem: Rem) => Promise<void>
  onOutdent: (rem: Rem) => Promise<void>
  onDeleteEmpty: (rem: Rem) => Promise<void>
}

function PortalBulletTree({
  rem,
  childrenByParent,
  remById,
  depth,
  visited,
  editingId,
  draftText,
  onStartEdit,
  onChangeDraft,
  onCommitEdit,
  onCancelEdit,
  onIndent,
  onOutdent,
  onDeleteEmpty,
}: PortalRowProps) {
  const isEditing = editingId === rem.id
  const children = (childrenByParent.get(rem.id) ?? []).filter(
    (r) => r.type === 'bullet' || r.type === 'portal',
  )

  return (
    <div className="py-0.5">
      <div className="flex items-start gap-2 text-sm group">
        <span className="mt-2 size-1.5 rounded-full bg-foreground/60 shrink-0" />
        <div className="flex-1 min-w-0">
          {isEditing ? (
            <input
              autoFocus
              data-testid={`portal-inline-input-${rem.id}`}
              value={draftText}
              onChange={(e) => onChangeDraft(e.target.value)}
              onBlur={() => void onCommitEdit(rem, false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  e.stopPropagation()
                  void onCommitEdit(rem, true)
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  onCancelEdit()
                } else if (e.key === 'Tab') {
                  e.preventDefault()
                  e.stopPropagation()
                  if (e.shiftKey) {
                    void onOutdent(rem)
                  } else {
                    void onIndent(rem)
                  }
                } else if (e.key === 'Backspace' && draftText.length === 0) {
                  e.preventDefault()
                  e.stopPropagation()
                  void onDeleteEmpty(rem)
                }
              }}
              className="w-full rounded border border-ring/60 bg-background px-1.5 py-0.5 text-sm outline-none"
            />
          ) : (
            <button
              type="button"
              data-testid={`portal-bullet-${rem.id}`}
              onClick={() => onStartEdit(rem)}
              className="w-full text-left rounded px-1 -mx-1 py-0.5 hover:bg-accent/50 transition-colors cursor-text"
            >
              {rem.content ? (
                <FormattedText
                  text={rem.content}
                  interactive={false}
                  remById={remById}
                />
              ) : (
                <span className="text-muted-foreground italic">Empty bullet</span>
              )}
            </button>
          )}
        </div>
      </div>

      {!rem.collapsed && children.length > 0 && (
        <div className="rem-portal-group border-l border-border/60 pl-3 ml-1">
          {children.map((child) => {
            if (child.type === 'portal') {
              if (child.portalTargetId && visited.has(child.portalTargetId)) {
                return (
                  <div
                    key={child.id}
                    className="text-xs italic text-muted-foreground py-0.5"
                  >
                    Nested embed cycle hidden
                  </div>
                )
              }
              return null
            }
            return (
              <PortalBulletTree
                key={child.id}
                rem={child}
                childrenByParent={childrenByParent}
                remById={remById}
                depth={depth + 1}
                visited={visited}
                editingId={editingId}
                draftText={draftText}
                onStartEdit={onStartEdit}
                onChangeDraft={onChangeDraft}
                onCommitEdit={onCommitEdit}
                onCancelEdit={onCancelEdit}
                onIndent={onIndent}
                onOutdent={onOutdent}
                onDeleteEmpty={onDeleteEmpty}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

export function LivePortalView({
  portalRem,
  target,
  onRemovePortal,
}: LivePortalViewProps) {
  const host = useEditorHost()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftText, setDraftText] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)

  const childrenByParent = useMemo(
    () => buildSortedActiveChildrenMap(host.allRems),
    [host.allRems],
  )
  const remById = useMemo(
    () => new Map(host.allRems.map((r) => [r.id, r])),
    [host.allRems],
  )

  const directChildren = useMemo(
    () =>
      (childrenByParent.get(target.id) ?? []).filter(
        (r) => r.type === 'bullet',
      ),
    [childrenByParent, target.id],
  )

  const hiddenSet = useMemo(
    () => new Set(portalRem?.portalHiddenChildIds ?? []),
    [portalRem?.portalHiddenChildIds],
  )
  const visibleChildren = useMemo(
    () => directChildren.filter((c) => !hiddenSet.has(c.id)),
    [directChildren, hiddenSet],
  )

  const includeInStudy = Boolean(portalRem?.portalIncludeInStudy)
  const visited = useMemo(() => new Set([target.id]), [target.id])

  async function handleCommitEdit(rem: Rem, createSiblingAfter = false) {
    const trimmedDraft = draftText
    setEditingId(null)
    if (trimmedDraft !== rem.content) {
      await updateRemContent(rem.id, trimmedDraft)
    }
    if (createSiblingAfter && rem.parentId) {
      const siblings = childrenByParent.get(rem.parentId) ?? []
      const idx = siblings.findIndex((s) => s.id === rem.id)
      const nextSibling = idx !== -1 ? siblings[idx + 1] : undefined
      const created = await createRem({
        parentId: rem.parentId,
        type: 'bullet',
        content: '',
        afterOrderKey: rem.orderKey,
        beforeOrderKey: nextSibling?.orderKey ?? null,
      })
      setEditingId(created.id)
      setDraftText('')
    }
  }

  async function handleAddChild() {
    const created = await createRem({
      parentId: target.id,
      type: 'bullet',
      content: '',
    })
    setEditingId(created.id)
    setDraftText('')
  }

  async function handleIndent(rem: Rem) {
    if (draftText !== rem.content) {
      await updateRemContent(rem.id, draftText)
    }
    await indentRem(rem.id)
  }

  async function handleOutdent(rem: Rem) {
    if (draftText !== rem.content) {
      await updateRemContent(rem.id, draftText)
    }
    await outdentRem(rem.id, target.id)
  }

  async function handleDeleteEmpty(rem: Rem) {
    setEditingId(null)
    await softDeleteRem(rem.id)
  }

  async function toggleHiddenChild(childId: string) {
    if (!portalRem) return
    const next = new Set(hiddenSet)
    if (next.has(childId)) next.delete(childId)
    else next.add(childId)
    await updatePortalConfig(portalRem.id, { hiddenChildIds: [...next] })
  }

  return (
    <div
      data-testid="live-portal-view"
      className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={() => host.onZoomRem(target.id)}
          className="inline-flex items-center gap-1.5 font-medium text-sky-500 dark:text-sky-400 hover:underline cursor-pointer truncate"
        >
          <Link2 className="size-3.5 shrink-0" />
          <span className="truncate">
            Embed · {target.content || 'Untitled'}
          </span>
          <ArrowUpRight className="size-3 shrink-0" />
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {portalRem && (
            <>
              <button
                type="button"
                data-testid="portal-study-toggle"
                aria-pressed={includeInStudy}
                title={
                  includeInStudy
                    ? 'Included in this document study queue'
                    : 'Click to include embedded cards in this document study queue'
                }
                onClick={() =>
                  void updatePortalConfig(portalRem.id, {
                    includeInStudy: !includeInStudy,
                  })
                }
                className={cn(
                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer border',
                  includeInStudy
                    ? 'border-primary/40 bg-primary/15 text-primary font-medium'
                    : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <BookOpen className="size-3" />
                <span>In study</span>
              </button>

              {directChildren.length > 0 && (
                <button
                  type="button"
                  data-testid="portal-filter-toggle"
                  aria-expanded={filterOpen}
                  title="Choose which child bullets to show"
                  onClick={() => setFilterOpen((prev) => !prev)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer border',
                    filterOpen || hiddenSet.size > 0
                      ? 'border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                      : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  <Filter className="size-3" />
                  <span>
                    Filter
                    {hiddenSet.size > 0
                      ? ` (${visibleChildren.length}/${directChildren.length})`
                      : ''}
                  </span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            title="Add bullet inside embedded note"
            onClick={() => void handleAddChild()}
            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
          >
            <Plus className="size-3" />
            <span>Add</span>
          </button>

          <button
            type="button"
            title="Remove embed"
            onClick={onRemovePortal}
            className="p-1.5 sm:p-1 rounded text-muted-foreground hover:text-destructive cursor-pointer"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      {filterOpen && portalRem && directChildren.length > 0 && (
        <div
          data-testid="portal-filter-checklist"
          className="rounded-md border bg-background/90 p-2 space-y-1 text-xs"
        >
          <div className="text-[11px] font-medium text-muted-foreground pb-0.5">
            Visible child bullets
          </div>
          {directChildren.map((child) => {
            const visible = !hiddenSet.has(child.id)
            return (
              <button
                key={child.id}
                type="button"
                onClick={() => void toggleHiddenChild(child.id)}
                className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-accent cursor-pointer"
              >
                <span
                  className={cn(
                    'size-3.5 rounded border flex items-center justify-center shrink-0',
                    visible
                      ? 'bg-primary border-primary text-primary-foreground'
                      : 'border-muted-foreground/50',
                  )}
                >
                  {visible && <Check className="size-2.5 stroke-[2.5]" />}
                </span>
                <span className="truncate">{child.content || 'Empty bullet'}</span>
              </button>
            )
          })}
        </div>
      )}

      {visibleChildren.length > 0 ? (
        <div className="space-y-0.5">
          {visibleChildren.map((child) => (
            <PortalBulletTree
              key={child.id}
              rem={child}
              childrenByParent={childrenByParent}
              remById={remById}
              depth={0}
              visited={visited}
              editingId={editingId}
              draftText={draftText}
              onStartEdit={(r) => {
                setEditingId(r.id)
                setDraftText(r.content)
              }}
              onChangeDraft={setDraftText}
              onCommitEdit={handleCommitEdit}
              onCancelEdit={() => setEditingId(null)}
              onIndent={handleIndent}
              onOutdent={handleOutdent}
              onDeleteEmpty={handleDeleteEmpty}
            />
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic py-1">
          {directChildren.length > 0
            ? 'All child bullets are hidden by filter.'
            : 'No bullets in this note yet.'}
        </p>
      )}
    </div>
  )
}
