import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from '@tiptap/react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  GripVertical,
  ListOrdered,
  Plus,
} from 'lucide-react'
import { LivePortalView } from '@/components/editor/LivePortalView'
import type { BlockDropPlacement } from '@/components/editor/outlinerCommands'
import {
  TodoStatusGlyph,
  TodoStatusPickerPopover,
} from '@/components/editor/TodoStatusControls'
import { useEditorBlockHost, useEditorHost } from '@/components/editor/useEditorHost'
import { WikiLinkHoverPreview } from '@/components/WikiLinkHoverPreview'
import {
  getOperatorCardKind,
  isChildCardOperator,
  type CardOperator,
} from '@/lib/cardParser'
import {
  TODO_STATUS_META,
  nextTodoStatus,
  normalizeTodoStatus,
  type TodoStatus,
} from '@/lib/markdownParser'
import { resolveWikiLink } from '@/lib/referenceParser'
import { cn } from '@/lib/utils'
import type { HighlightColor } from '@/types/domain'

function findAncestorRemId(props: NodeViewProps): string | null {
  const pos = props.getPos()
  if (typeof pos !== 'number') return null
  const $pos = props.editor.state.doc.resolve(pos)
  for (let d = $pos.depth; d >= 1; d--) {
    const ancestor = $pos.node(d)
    if (
      ancestor.type.name === 'remBlock' &&
      typeof ancestor.attrs.id === 'string'
    ) {
      return ancestor.attrs.id
    }
  }
  return null
}

type CardDirectionKind =
  | 'forward'
  | 'reverse'
  | 'bidirectional'
  | 'multiline'
  | 'multiline_reverse'
  | 'multiline_bidi'
  | 'ordered_list'

function DisabledDirectionIcon({
  direction,
}: {
  direction: CardDirectionKind
}) {
  const maskId = useId()

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-direction-icon={direction}
      className="size-3.5"
    >
      <defs>
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <line
            x1="3"
            y1="3"
            x2="21"
            y2="21"
            stroke="black"
            strokeWidth={5.2}
            strokeLinecap="round"
          />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        {direction === 'forward' && (
          <>
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </>
        )}
        {direction === 'reverse' && (
          <>
            <path d="M19 12H5" />
            <path d="m12 19-7-7 7-7" />
          </>
        )}
        {direction === 'bidirectional' && (
          <>
            <path d="M4 7h16" />
            <path d="m16 3 4 4-4 4" />
            <path d="M20 17H4" />
            <path d="m8 21-4-4 4-4" />
          </>
        )}
        {direction === 'multiline' && (
          <>
            <path d="M12 5v14" />
            <path d="m19 12-7 7-7-7" />
          </>
        )}
        {direction === 'multiline_reverse' && (
          <>
            <path d="M12 19V5" />
            <path d="m5 12 7-7 7 7" />
          </>
        )}
        {direction === 'multiline_bidi' && (
          <>
            <path d="M12 4v16" />
            <path d="m8 8 4-4 4 4" />
            <path d="m16 16-4 4-4-4" />
          </>
        )}
        {direction === 'ordered_list' && (
          <>
            <path d="M10 6h11" />
            <path d="M10 12h11" />
            <path d="M10 18h11" />
            <path d="M4 6h1v4" />
            <path d="M4 10h2" />
            <path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
          </>
        )}
      </g>
      <line x1="4" y1="4" x2="20" y2="20" data-disabled-strike="" />
    </svg>
  )
}

export function CardDelimiterView(props: NodeViewProps) {
  const host = useEditorHost()
  const remId = findAncestorRemId(props)
  const cards = remId ? host.cardsByRem.get(remId) ?? [] : []
  const isSuspended = cards.length > 0 && cards.every((c) => c.suspended)
  const op = (props.node.attrs.operator as CardOperator) || '::'

  const cardKind = getOperatorCardKind(op)
  const isChildCard = isChildCardOperator(op)
  const childCount =
    isChildCard && remId
      ? (host.nonEmptyChildBulletCountByParent.get(remId) ?? 0)
      : 0

  const isReverse =
    op === '<<' ||
    op === '←' ||
    op === '⇐' ||
    op === '<<<' ||
    op === '↑' ||
    op === '<<*' ||
    op === '<<1'
  const isBidi =
    op === '<>' ||
    op === '↔' ||
    op === '⇔' ||
    op === '<>>' ||
    op === '↕' ||
    op === '<>*' ||
    op === '<>1'

  const directionLabel: CardDirectionKind =
    cardKind === 'ordered_list'
      ? 'ordered_list'
      : cardKind === 'multiline'
        ? isReverse
          ? 'multiline_reverse'
          : isBidi
            ? 'multiline_bidi'
            : 'multiline'
        : isReverse
          ? 'reverse'
          : isBidi
            ? 'bidirectional'
            : 'forward'

  const Icon =
    cardKind === 'ordered_list'
      ? ListOrdered
      : cardKind === 'multiline'
        ? isReverse
          ? ArrowUp
          : isBidi
            ? ArrowUpDown
            : ArrowDown
        : isReverse
          ? ArrowLeft
          : isBidi
            ? ArrowLeftRight
            : ArrowRight

  const kindDescription =
    cardKind === 'ordered_list'
      ? `ordered list${isReverse ? ' (reverse)' : isBidi ? ' (bidirectional)' : ''}`
      : directionLabel

  return (
    <NodeViewWrapper
      as="span"
      className="inline-flex align-middle mx-1 select-none"
    >
      <button
        type="button"
        contentEditable={false}
        data-card-delimiter-btn=""
        data-suspended={isSuspended ? 'true' : 'false'}
        data-direction={directionLabel}
        data-card-kind={cardKind}
        aria-label={
          isSuspended
            ? `Disabled ${kindDescription} card delimiter`
            : `${kindDescription} card delimiter`
        }
        title={
          isSuspended
            ? `Card disabled (${kindDescription}) — click to configure`
            : `Click to configure card type/direction (${kindDescription}) or disable`
        }
        onMouseDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!remId) return
          host.onOpenCardConfig(remId, e.currentTarget.getBoundingClientRect())
        }}
        className={cn(
          'inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1 sm:px-1.5 sm:py-0.5 text-xs transition-colors cursor-pointer',
          props.selected && 'ring-2 ring-primary/60',
          isSuspended
            ? 'border-dashed border-muted-foreground/45 bg-transparent text-muted-foreground hover:border-muted-foreground/80 hover:bg-muted/40 hover:text-foreground'
            : 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20',
        )}
      >
        {isSuspended ? (
          <DisabledDirectionIcon direction={directionLabel} />
        ) : (
          <Icon className="size-3.5" />
        )}
        {cardKind === 'ordered_list' && isReverse && (
          <ArrowLeft className="size-2.5 opacity-80" />
        )}
        {cardKind === 'ordered_list' && isBidi && (
          <ArrowLeftRight className="size-2.5 opacity-80" />
        )}
        {isChildCard && childCount > 0 && (
          <span className="text-[10px] font-medium tabular-nums leading-none opacity-85">
            {childCount}
          </span>
        )}
      </button>
    </NodeViewWrapper>
  )
}

export function WikiLinkView(props: NodeViewProps) {
  const host = useEditorHost()
  const targetId =
    typeof props.node.attrs.targetId === 'string' && props.node.attrs.targetId
      ? props.node.attrs.targetId
      : null
  const title = String(props.node.attrs.title ?? '').trim()
  const alias =
    typeof props.node.attrs.alias === 'string' && props.node.attrs.alias.trim()
      ? props.node.attrs.alias.trim()
      : null

  const target = useMemo(
    () =>
      resolveWikiLink(host.allRems, {
        targetId,
        title,
        alias,
        raw: '',
      }),
    [host.allRems, targetId, title, alias],
  )

  const liveTitle = target ? target.content.trim() : title
  const displayText = alias || liveTitle || 'Untitled'
  const isMissingTarget = Boolean(targetId && !target)

  const btnRef = useRef<HTMLButtonElement | null>(null)
  const [previewAnchor, setPreviewAnchor] = useState<DOMRect | null>(null)
  const openTimerRef = useRef<number | null>(null)
  const closeTimerRef = useRef<number | null>(null)

  const clearTimers = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  useEffect(() => clearTimers, [])

  const scheduleOpen = () => {
    if (!target) return
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    if (previewAnchor || openTimerRef.current !== null) return
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null
      if (btnRef.current) {
        setPreviewAnchor(btnRef.current.getBoundingClientRect())
      }
    }, 250)
  }

  const scheduleClose = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setPreviewAnchor(null)
    }, 150)
  }

  return (
    <NodeViewWrapper
      as="span"
      className="inline mx-0.5 align-baseline select-none"
    >
      <button
        ref={btnRef}
        type="button"
        contentEditable={false}
        title={
          isMissingTarget
            ? `Missing note (${title || targetId})`
            : `Open [[${liveTitle}]]`
        }
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onMouseDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          clearTimers()
          setPreviewAnchor(null)
          if (target) {
            host.onOpenReference({ targetId: target.id, title: target.content })
          } else if (title) {
            host.onOpenReference({ targetId, title })
          }
        }}
        className={cn(
          'inline rounded px-1.5 py-0.5 font-medium transition-colors cursor-pointer text-[0.95em]',
          isMissingTarget
            ? 'border border-dashed border-muted-foreground/45 bg-muted/40 text-muted-foreground hover:bg-muted/70'
            : 'bg-sky-500/15 text-sky-500 dark:text-sky-400 hover:bg-sky-500/25 border border-sky-500/30',
          props.selected && 'ring-2 ring-sky-400/60',
        )}
      >
        {displayText}
      </button>

      {previewAnchor && target && (
        <WikiLinkHoverPreview
          target={target}
          allRems={host.allRems}
          cardsByRem={host.cardsByRem}
          anchorRect={previewAnchor}
          onMouseEnter={scheduleOpen}
          onMouseLeave={scheduleClose}
          onOpen={() => {
            clearTimers()
            setPreviewAnchor(null)
            host.onOpenReference({ targetId: target.id, title: target.content })
          }}
          onOpenInSplit={
            host.onOpenInSplit
              ? (id) => {
                  clearTimers()
                  setPreviewAnchor(null)
                  host.onOpenInSplit?.(id)
                }
              : undefined
          }
        />
      )}
    </NodeViewWrapper>
  )
}

interface ChildTodoProgress {
  done: number
  inProgress: number
  total: number
}

function countChildTodoProgress(
  remBlockNode: NodeViewProps['node'] | null | undefined,
): ChildTodoProgress | null {
  if (!remBlockNode || remBlockNode.childCount < 2) return null
  const group = remBlockNode.lastChild
  if (!group || group.type.name !== 'remGroup') return null

  let done = 0
  let inProgress = 0
  let total = 0

  for (let i = 0; i < group.childCount; i += 1) {
    const child = group.child(i)
    const body = child.firstChild
    if (!body || body.type.name !== 'bulletTodo') continue
    const childStatus = normalizeTodoStatus(
      body.attrs.status,
      body.attrs.checked,
    )
    if (childStatus === 'cancelled') continue
    total += 1
    if (childStatus === 'done') done += 1
    else if (childStatus === 'in_progress') inProgress += 1
  }

  return total > 0 ? { done, inProgress, total } : null
}

function readTodoProgressForView(
  props: NodeViewProps,
): ChildTodoProgress | null {
  const pos = props.getPos()
  if (typeof pos !== 'number') return null
  const docSize = props.editor.state.doc.content.size
  if (pos < 0 || pos > docSize) return null
  try {
    const $pos = props.editor.state.doc.resolve(pos)
    if ($pos.depth >= 1 && $pos.parent.type.name === 'remBlock') {
      return countChildTodoProgress($pos.parent)
    }
  } catch {
    return null
  }
  return null
}

export function BulletTodoView(props: NodeViewProps) {
  const status = normalizeTodoStatus(
    props.node.attrs.status,
    props.node.attrs.checked,
  )
  const isEmpty = props.node.content.size === 0
  const meta = TODO_STATUS_META[status]

  const [pickerOpen, setPickerOpen] = useState(false)
  const [progress, setProgress] = useState<ChildTodoProgress | null>(() =>
    readTodoProgressForView(props),
  )

  const checkboxBtnRef = useRef<HTMLButtonElement>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null)
  const suppressNextClickRef = useRef(false)
  const getPosRef = useRef(props.getPos)
  useEffect(() => {
    getPosRef.current = props.getPos
  }, [props.getPos])

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    longPressOriginRef.current = null
  }, [])

  useEffect(() => clearLongPress, [clearLongPress])

  const closePicker = useCallback(() => {
    setPickerOpen(false)
  }, [])

  const applyStatus = useCallback(
    (next: TodoStatus) => {
      if (next !== status) {
        props.updateAttributes({ status: next })
      }
    },
    [props, status],
  )

  useEffect(() => {
    const editor = props.editor
    const syncProgress = () => {
      const pos = getPosRef.current()
      let next: ChildTodoProgress | null = null
      if (typeof pos === 'number' && pos >= 0 && pos <= editor.state.doc.content.size) {
        try {
          const $pos = editor.state.doc.resolve(pos)
          if ($pos.depth >= 1 && $pos.parent.type.name === 'remBlock') {
            next = countChildTodoProgress($pos.parent)
          }
        } catch {
          next = null
        }
      }
      setProgress((prev) => {
        if (prev === next) return prev
        if (!prev || !next) return next
        if (
          prev.done === next.done &&
          prev.inProgress === next.inProgress &&
          prev.total === next.total
        ) {
          return prev
        }
        return next
      })
    }

    syncProgress()
    editor.on('transaction', syncProgress)
    return () => {
      editor.off('transaction', syncProgress)
    }
  }, [props.editor])

  const ariaChecked =
    status === 'done' ? true : status === 'in_progress' ? 'mixed' : false

  return (
    <NodeViewWrapper className="rem-todo-row flex items-start gap-2 py-0.5">
      <span className="rem-todo-checkbox-slot flex items-center shrink-0">
        <button
          ref={checkboxBtnRef}
          type="button"
          role="checkbox"
          aria-checked={ariaChecked}
          aria-label={`${meta.label} — ${meta.ariaAction}`}
          title={`${meta.label} (click to cycle, right-click for all)`}
          data-todo-status={status}
          contentEditable={false}
          onMouseDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') return
            clearLongPress()
            longPressOriginRef.current = { x: e.clientX, y: e.clientY }
            longPressTimerRef.current = window.setTimeout(() => {
              longPressTimerRef.current = null
              longPressOriginRef.current = null
              suppressNextClickRef.current = true
              setPickerOpen(true)
            }, 420)
          }}
          onPointerMove={(e) => {
            const origin = longPressOriginRef.current
            if (!origin) return
            if (
              Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 6
            ) {
              clearLongPress()
            }
          }}
          onPointerUp={clearLongPress}
          onPointerCancel={clearLongPress}
          onPointerLeave={clearLongPress}
          onContextMenu={(e) => {
            e.preventDefault()
            e.stopPropagation()
            clearLongPress()
            setPickerOpen(true)
          }}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            if (suppressNextClickRef.current) {
              suppressNextClickRef.current = false
              return
            }
            if (pickerOpen) {
              setPickerOpen(false)
            }
            props.updateAttributes({ status: nextTodoStatus(status) })
          }}
          className="group/todo flex items-center justify-center rounded cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TodoStatusGlyph status={status} />
        </button>
      </span>
      <div className="relative flex-1 min-w-0">
        {isEmpty && (
          <span
            contentEditable={false}
            aria-hidden="true"
            className="rem-todo-placeholder pointer-events-none select-none absolute left-0 top-0"
          >
            To-do...
          </span>
        )}
        <NodeViewContent
          className={cn(
            'rem-todo-text outline-none',
            status === 'done' && 'line-through text-muted-foreground',
            status === 'cancelled' &&
              'line-through text-muted-foreground/70 decoration-muted-foreground/50',
          )}
        />
      </div>
      {progress && (
        <span
          contentEditable={false}
          data-todo-progress={`${progress.done}/${progress.total}`}
          title={`${progress.done} of ${progress.total} sub-tasks done${progress.inProgress > 0 ? ` (${progress.inProgress} in progress)` : ''}`}
          className="rem-todo-checkbox-slot flex items-center shrink-0 select-none"
        >
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[10px] font-medium font-mono tabular-nums leading-none',
              progress.done === progress.total
                ? 'bg-success/15 text-success'
                : progress.inProgress > 0
                  ? 'bg-primary/15 text-primary'
                  : 'bg-muted text-muted-foreground',
            )}
          >
            {progress.done}/{progress.total}
          </span>
        </span>
      )}
      <TodoStatusPickerPopover
        open={pickerOpen}
        anchorRef={checkboxBtnRef}
        currentStatus={status}
        onSelect={applyStatus}
        onClose={closePicker}
      />
    </NodeViewWrapper>
  )
}

export function PortalBlockView(props: NodeViewProps) {
  const host = useEditorHost()
  const remId = findAncestorRemId(props)
  const portalRem = useMemo(
    () =>
      remId
        ? host.allRems.find((r) => r.id === remId && r.deletedAt === null) ?? null
        : null,
    [host.allRems, remId],
  )
  const targetId = String(props.node.attrs.targetId ?? '')
  const target = host.allRems.find(
    (r) => r.id === targetId && r.deletedAt === null,
  )

  if (!target) {
    return (
      <NodeViewWrapper contentEditable={false} className="my-1.5 select-none">
        <div className="rounded-lg border border-dashed px-3 py-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>Embedded note deleted</span>
          <button
            type="button"
            onClick={() => remId && host.onRemovePortal(remId)}
            className="px-1.5 py-1 sm:p-0 hover:text-destructive cursor-pointer"
          >
            Remove
          </button>
        </div>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper contentEditable={false} className="my-1.5 select-none">
      <LivePortalView
        portalRem={portalRem}
        target={target}
        onRemovePortal={() => remId && host.onRemovePortal(remId)}
      />
    </NodeViewWrapper>
  )
}

export function RemBlockView(props: NodeViewProps) {
  const host = useEditorBlockHost()
  const [dropPlacement, setDropPlacement] = useState<BlockDropPlacement | null>(
    null,
  )
  const id = typeof props.node.attrs.id === 'string' ? props.node.attrs.id : ''
  const collapsed = Boolean(props.node.attrs.collapsed)
  const highlightColor =
    (props.node.attrs.highlightColor as HighlightColor | null | undefined) ??
    null
  const firstChild = props.node.firstChild
  const firstChildName = firstChild?.type.name ?? 'paragraph'
  const blockType =
    firstChildName === 'heading'
      ? `h${Number(firstChild?.attrs.level) || 1}`
      : firstChildName
  const isBulletBlock = firstChildName === 'paragraph'
  const hasChildren =
    props.node.childCount > 1 && props.node.lastChild?.type.name === 'remGroup'
  const isDraggingSelf = Boolean(id && host.draggingRemId === id)

  let isNested = false
  let orderedIndex: number | null = null
  const remPos = props.getPos()
  if (typeof remPos === 'number') {
    const $pos = props.editor.state.doc.resolve(remPos)
    if ($pos.depth >= 2 && $pos.parent.type.name === 'remGroup') {
      isNested = true
      const parentRem = $pos.node($pos.depth - 1)
      const parentBody = parentRem?.firstChild
      let isOrderedParent = false
      parentBody?.descendants((child) => {
        if (child.type.name === 'cardDelimiter') {
          const op = child.attrs.operator as CardOperator | undefined
          if (op && getOperatorCardKind(op) === 'ordered_list') {
            isOrderedParent = true
          }
          return false
        }
      })
      if (isOrderedParent) {
        orderedIndex = $pos.index($pos.depth) + 1
      }
    }
  }

  const showBulletDot =
    isBulletBlock &&
    (host.bulletDots === 'always' ||
      (host.bulletDots === 'nested' && isNested))
  const isMenuOpen = Boolean(id && host.openBlockMenuRemId === id)

  return (
    <NodeViewWrapper
      data-rem-block=""
      data-rem-id={id}
      data-block-type={blockType}
      data-nested={isNested ? 'true' : 'false'}
      data-menu-open={isMenuOpen ? 'true' : 'false'}
      data-collapsed={collapsed ? 'true' : 'false'}
      data-highlight-color={highlightColor ?? ''}
      className={cn(
        'rem-block relative py-0.5',
        isDraggingSelf && 'opacity-50',
      )}
    >
      <div
        onDragOver={(e) => {
          if (!host.draggingRemId || !id || host.draggingRemId === id) return
          e.preventDefault()
          e.stopPropagation()
          e.dataTransfer.dropEffect = 'move'
          const rect = e.currentTarget.getBoundingClientRect()
          const relY = (e.clientY - rect.top) / Math.max(1, rect.height)
          const relX = e.clientX - rect.left
          const next: BlockDropPlacement =
            relY < 0.3
              ? 'before'
              : relY > 0.7
                ? relX > 72
                  ? 'inside'
                  : 'after'
                : 'inside'
          if (dropPlacement !== next) {
            setDropPlacement(next)
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDropPlacement(null)
          }
        }}
        onDrop={(e) => {
          if (!host.draggingRemId && !e.dataTransfer.types.includes('application/x-opencard-rem-block')) {
            return
          }
          e.preventDefault()
          e.stopPropagation()
          const sourceId =
            e.dataTransfer.getData('application/x-opencard-rem-block') ||
            host.draggingRemId
          const placement = dropPlacement ?? 'after'
          setDropPlacement(null)
          host.onDragBlockEnd()
          if (sourceId && id && sourceId !== id) {
            host.onMoveBlock(sourceId, id, placement)
          }
        }}
        className={cn(
          'rem-row-wrap relative flex items-start gap-1 rounded transition-colors',
          dropPlacement === 'inside' && 'bg-primary/10 ring-1 ring-primary/50',
        )}
      >
        {dropPlacement === 'before' && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 rounded-full bg-primary" />
        )}
        {dropPlacement === 'after' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary" />
        )}

        <div
          contentEditable={false}
          className="rem-gutter relative flex items-center gap-0.5 shrink-0 select-none"
        >
          <div className="rem-gutter-actions flex items-center">
            <div className="rem-gutter-actions-pill flex items-center gap-0.5">
              <button
                type="button"
                title="Add block below"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation()
                  if (id) host.onInsertBlockBelow(id, true)
                }}
                className="size-5 rounded flex items-center justify-center text-muted-foreground/60 hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
              >
                <Plus className="size-3.5" />
              </button>

              <button
                type="button"
                data-drag-handle=""
                draggable
                title="Drag to reorder · Click for block menu"
                onDragStart={(e) => {
                  e.stopPropagation()
                  if (!id) return
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('application/x-opencard-rem-block', id)
                  host.onDragBlockStart(id)
                }}
                onDragEnd={() => {
                  setDropPlacement(null)
                  host.onDragBlockEnd()
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (id) {
                    host.onOpenBlockMenu(id, e.currentTarget.getBoundingClientRect())
                  }
                }}
                className="size-5 rounded flex items-center justify-center text-muted-foreground/60 hover:bg-accent hover:text-foreground transition-colors cursor-grab active:cursor-grabbing"
              >
                <GripVertical className="size-3.5" />
              </button>
            </div>
          </div>

          {hasChildren ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label={collapsed ? 'Expand' : 'Collapse'}
                title={collapsed ? 'Expand children' : 'Collapse children'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation()
                  props.updateAttributes({ collapsed: !collapsed })
                }}
                className="size-6 sm:size-4 rounded flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              >
                {collapsed ? (
                  <ChevronRight className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
              </button>
              {orderedIndex !== null && (
                <span
                  data-ordered-bullet={orderedIndex}
                  className="text-xs font-mono tabular-nums text-muted-foreground pr-0.5"
                >
                  {orderedIndex}.
                </span>
              )}
            </div>
          ) : orderedIndex !== null ? (
            <button
              type="button"
              title="Zoom into block"
              data-ordered-bullet={orderedIndex}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation()
                if (id) host.onZoomRem(id)
              }}
              className="min-w-5 h-6 sm:min-w-4 sm:h-4 px-0.5 rounded flex items-center justify-end text-xs font-mono tabular-nums text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
            >
              {orderedIndex}.
            </button>
          ) : showBulletDot ? (
            <button
              type="button"
              data-bullet-dot=""
              title="Zoom into block"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation()
                if (id) host.onZoomRem(id)
              }}
              className="size-6 sm:size-4 rounded-full flex items-center justify-center hover:bg-accent transition-colors cursor-pointer"
            >
              <span className="rem-bullet-dot size-1.5 rounded-full bg-foreground/45 transition-colors" />
            </button>
          ) : (
            <span className="rem-gutter-spacer w-4 shrink-0" aria-hidden="true" />
          )}
        </div>

        <NodeViewContent className="rem-node-content flex-1 min-w-0" />
      </div>
    </NodeViewWrapper>
  )
}
