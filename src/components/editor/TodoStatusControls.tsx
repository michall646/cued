import { useEffect, type RefObject } from 'react'
import { Check, Minus } from 'lucide-react'
import { FloatingPortal } from '@/components/FloatingPortal'
import {
  TODO_STATUS_META,
  TODO_STATUS_ORDER,
  type TodoStatus,
} from '@/lib/markdownParser'
import { useFloatingPosition } from '@/lib/useFloatingPosition'
import { cn } from '@/lib/utils'

interface TodoStatusGlyphProps {
  status: TodoStatus
  size?: 'sm' | 'md'
  className?: string
}

export function TodoStatusGlyph({
  status,
  size = 'md',
  className,
}: TodoStatusGlyphProps) {
  const sizeClass = size === 'sm' ? 'size-4' : 'size-5 sm:size-4'
  const iconClass = size === 'sm' ? 'size-2.5' : 'size-3'

  return (
    <span
      aria-hidden="true"
      className={cn(
        'rounded border flex items-center justify-center shrink-0 transition-colors select-none',
        sizeClass,
        status === 'todo' &&
          'border-muted-foreground/50 bg-transparent group-hover/todo:border-foreground',
        status === 'in_progress' &&
          'relative overflow-hidden border-primary bg-primary/15 text-primary',
        status === 'done' &&
          'bg-primary border-primary text-primary-foreground',
        status === 'cancelled' &&
          'border-muted-foreground/45 bg-muted/70 text-muted-foreground',
        className,
      )}
    >
      {status === 'in_progress' && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/2 bg-primary"
        />
      )}
      {status === 'done' && (
        <Check className={cn(iconClass, 'stroke-[2.5]')} />
      )}
      {status === 'cancelled' && (
        <Minus className={cn(iconClass, 'stroke-[2.5]')} />
      )}
    </span>
  )
}

interface TodoStatusPickerPopoverProps {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  currentStatus: TodoStatus
  onSelect: (status: TodoStatus) => void
  onClose: () => void
}

export function TodoStatusPickerPopover({
  open,
  anchorRef,
  currentStatus,
  onSelect,
  onClose,
}: TodoStatusPickerPopoverProps) {
  const { floatingRef, style } = useFloatingPosition({
    open,
    anchorRef,
    preferredPlacement: 'bottom',
    align: 'start',
    offset: 4,
    margin: 8,
    fallbackWidth: 172,
    fallbackHeight: 152,
    scrollable: false,
  })

  useEffect(() => {
    if (!open) return
    function handleDown(e: PointerEvent) {
      const target = e.target as Node
      if (
        floatingRef.current &&
        !floatingRef.current.contains(target) &&
        !(anchorRef.current && anchorRef.current.contains(target))
      ) {
        onClose()
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('pointerdown', handleDown)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handleDown)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose, floatingRef, anchorRef])

  if (!open) return null

  return (
    <FloatingPortal>
      <div
        ref={floatingRef}
        style={style}
        role="menu"
        aria-label="Choose to-do status"
        contentEditable={false}
        data-todo-status-picker=""
        onMouseDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        className="z-50 w-[172px] rounded-xl border bg-popover p-1 text-popover-foreground shadow-2xl space-y-0.5 text-xs select-none"
      >
        {TODO_STATUS_ORDER.map((status) => {
          const meta = TODO_STATUS_META[status]
          const active = status === currentStatus
          return (
            <button
              key={status}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              data-todo-status-option={status}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onSelect(status)
                onClose()
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors cursor-pointer',
                active
                  ? 'bg-accent text-accent-foreground font-medium'
                  : 'hover:bg-accent/70',
              )}
            >
              <TodoStatusGlyph status={status} size="sm" />
              <span className="flex-1 truncate">{meta.label}</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                {meta.syntax}
              </span>
            </button>
          )
        })}
      </div>
    </FloatingPortal>
  )
}
