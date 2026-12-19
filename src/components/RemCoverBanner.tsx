import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { ImageOff, Moon, MoveVertical, Sun, Trash2 } from 'lucide-react'
import {
  clampCoverPositionY,
  computeRepositionedY,
  getCoverPresetForSrc,
  hasSeparateDarkCover,
  resolveCoverForScheme,
  resolveCoverPresetVisual,
  type RemCoverPreset,
} from '@/lib/remCover'
import { useColorScheme } from '@/lib/useColorScheme'
import { useResolvedImageSrc } from '@/lib/useResolvedImageSrc'
import { cn } from '@/lib/utils'
import type { RemColor, RemCover } from '@/types/domain'

export function CoverPresetBackdrop({
  preset,
  iconColor,
  colorScheme,
  className,
}: {
  preset: RemCoverPreset
  iconColor?: RemColor | null
  colorScheme?: 'light' | 'dark'
  className?: string
}) {
  const detectedScheme = useColorScheme()
  const visual = resolveCoverPresetVisual(preset, {
    iconColor,
    colorScheme: colorScheme ?? detectedScheme,
  })
  return (
    <div
      data-cover-preset-backdrop=""
      data-cover-preset-id={preset.id}
      data-cover-reactive={preset.reactive ? 'true' : undefined}
      style={{ background: visual.background }}
      className={cn('relative w-full h-full overflow-hidden', className)}
    >
      {visual.patternOverlay && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: visual.patternOverlay.backgroundImage,
            backgroundSize: visual.patternOverlay.backgroundSize,
            opacity: visual.patternOverlay.opacity ?? 1,
          }}
        />
      )}
    </div>
  )
}

interface RemCoverBannerProps {
  cover: RemCover
  iconColor?: RemColor | null
  colorScheme?: 'light' | 'dark'
  readOnly?: boolean
  resolveImageUrl?: (src: string) => string | null
  onOpenPicker?: () => void
  onUpdatePosition?: (positionY: number) => void
  onRemove?: () => void
  overlay?: ReactNode
  className?: string
}

export function RemCoverBanner({
  cover,
  iconColor,
  colorScheme,
  readOnly = false,
  resolveImageUrl,
  onOpenPicker,
  onUpdatePosition,
  onRemove,
  overlay,
  className,
}: RemCoverBannerProps) {
  const bannerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startClientY: number
    startPosY: number
    height: number
  } | null>(null)

  const detectedScheme = useColorScheme()
  const activeScheme = colorScheme ?? detectedScheme
  const activeVariant = resolveCoverForScheme(cover, activeScheme)
  const hasModePair = hasSeparateDarkCover(cover)

  const preset = getCoverPresetForSrc(activeVariant.src)
  const hookResult = useResolvedImageSrc(
    preset || resolveImageUrl ? '' : activeVariant.src,
  )
  const resolvedUrl = preset
    ? null
    : resolveImageUrl
      ? resolveImageUrl(activeVariant.src)
      : hookResult.resolvedUrl
  const loading = preset || resolveImageUrl ? false : hookResult.loading

  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const hasError = Boolean(resolvedUrl && failedUrl === resolvedUrl)

  const [repositionState, setRepositionState] = useState<{
    key: string
    draftY: number
  } | null>(null)
  const [dragging, setDragging] = useState(false)

  const repositionKey = `${activeScheme}:${activeVariant.src}`
  const isRepositioning =
    !readOnly && !preset && repositionState?.key === repositionKey
  const activePositionY = isRepositioning
    ? repositionState.draftY
    : clampCoverPositionY(activeVariant.positionY)

  function enterReposition() {
    setRepositionState({
      key: repositionKey,
      draftY: clampCoverPositionY(activeVariant.positionY),
    })
  }

  function cancelReposition() {
    dragRef.current = null
    setDragging(false)
    setRepositionState(null)
  }

  function saveReposition() {
    const nextY = activePositionY
    dragRef.current = null
    setDragging(false)
    setRepositionState(null)
    onUpdatePosition?.(nextY)
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isRepositioning) return
    if ((e.target as HTMLElement | null)?.closest('button')) return
    const height = bannerRef.current?.getBoundingClientRect().height || 160
    dragRef.current = {
      pointerId: e.pointerId,
      startClientY: e.clientY,
      startPosY: activePositionY,
      height,
    }
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!isRepositioning || !drag || drag.pointerId !== e.pointerId) return
    const deltaY = e.clientY - drag.startClientY
    const nextY = computeRepositionedY(drag.startPosY, deltaY, drag.height)
    setRepositionState({ key: repositionKey, draftY: nextY })
  }

  function handlePointerEnd(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null
    setDragging(false)
    e.currentTarget.releasePointerCapture?.(e.pointerId)
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (!isRepositioning) return
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setRepositionState((prev) => ({
        key: repositionKey,
        draftY: clampCoverPositionY(
          (prev?.key === repositionKey
            ? prev.draftY
            : clampCoverPositionY(activeVariant.positionY)) - 5,
        ),
      }))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setRepositionState((prev) => ({
        key: repositionKey,
        draftY: clampCoverPositionY(
          (prev?.key === repositionKey
            ? prev.draftY
            : clampCoverPositionY(activeVariant.positionY)) + 5,
        ),
      }))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setRepositionState({ key: repositionKey, draftY: 0 })
    } else if (e.key === 'End') {
      e.preventDefault()
      setRepositionState({ key: repositionKey, draftY: 100 })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      saveReposition()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancelReposition()
    }
  }

  return (
    <div
      ref={bannerRef}
      data-testid="rem-cover-banner"
      data-cover-scheme={activeScheme}
      role={isRepositioning ? 'slider' : undefined}
      tabIndex={isRepositioning ? 0 : undefined}
      aria-label={isRepositioning ? 'Reposition cover vertically' : undefined}
      aria-valuemin={isRepositioning ? 0 : undefined}
      aria-valuemax={isRepositioning ? 100 : undefined}
      aria-valuenow={isRepositioning ? activePositionY : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      className={cn(
        'group/cover relative w-full h-28 sm:h-36 md:h-40 overflow-hidden border-b border-border/50 bg-muted/30 select-none outline-none',
        isRepositioning &&
          (dragging ? 'cursor-grabbing' : 'cursor-grab') +
            ' ring-2 ring-inset ring-primary/60',
        className,
      )}
    >
      {preset ? (
        <CoverPresetBackdrop
          preset={preset}
          iconColor={iconColor}
          colorScheme={activeScheme}
        />
      ) : loading ? (
        <div className="w-full h-full animate-pulse bg-muted/60" />
      ) : !resolvedUrl || hasError ? (
        <div
          data-cover-missing="true"
          className="w-full h-full flex items-center justify-center gap-2 text-xs text-muted-foreground bg-muted/40"
        >
          <ImageOff className="size-4 shrink-0" />
          <span>Cover image unavailable</span>
        </div>
      ) : (
        <img
          src={resolvedUrl}
          alt=""
          draggable={false}
          onError={() => setFailedUrl(resolvedUrl)}
          style={{ objectPosition: `50% ${activePositionY}%` }}
          className="w-full h-full object-cover select-none pointer-events-none"
        />
      )}

      {isRepositioning && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-3">
          <div className="rounded-full border border-white/15 bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-md shadow-md">
            Drag image vertically to reposition &middot; {activePositionY}%
          </div>
        </div>
      )}

      {!readOnly && isRepositioning && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 right-3 sm:right-4 z-10 flex items-center gap-1 rounded-lg border border-white/15 bg-black/65 p-1 text-xs text-white backdrop-blur-md shadow-md"
        >
          {activePositionY !== 50 && (
            <button
              type="button"
              onClick={() => setRepositionState({ key: repositionKey, draftY: 50 })}
              className="rounded-md px-2 py-1 text-[11px] font-medium text-white/85 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
            >
              Center
            </button>
          )}
          <button
            type="button"
            data-testid="cover-reposition-save"
            onClick={saveReposition}
            className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-900 hover:bg-white/90 transition-colors cursor-pointer"
          >
            Save position
          </button>
          <button
            type="button"
            data-testid="cover-reposition-cancel"
            onClick={cancelReposition}
            className="rounded-md px-2 py-1 text-[11px] font-medium text-white/85 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {overlay && !isRepositioning && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-x-0 bottom-2 z-10"
        >
          {overlay}
        </div>
      )}

      {!readOnly && !isRepositioning && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2.5 right-3 sm:right-4 z-10 flex items-center gap-0.5 rounded-lg border border-white/15 bg-black/60 p-0.5 text-white backdrop-blur-md shadow-md opacity-100 sm:opacity-0 sm:group-hover/cover:opacity-100 sm:group-focus-within/cover:opacity-100 transition-opacity"
        >
          {onOpenPicker && (
            <button
              type="button"
              data-testid="cover-change-btn"
              onClick={onOpenPicker}
              className="inline-flex items-center gap-1 rounded-md px-2 sm:px-2.5 py-1 text-[11px] font-medium hover:bg-white/15 transition-colors cursor-pointer"
            >
              {hasModePair &&
                (activeScheme === 'dark' ? (
                  <Moon className="size-3 opacity-85" />
                ) : (
                  <Sun className="size-3 opacity-85" />
                ))}
              <span className="sm:hidden">Cover</span>
              <span className="hidden sm:inline">Change cover</span>
            </button>
          )}
          {!preset && Boolean(resolvedUrl) && !hasError && onUpdatePosition && (
            <button
              type="button"
              data-testid="cover-reposition-btn"
              aria-label="Reposition cover"
              title="Reposition cover"
              onClick={enterReposition}
              className="inline-flex items-center gap-1 rounded-md px-1.5 sm:px-2 py-1 text-[11px] font-medium hover:bg-white/15 transition-colors cursor-pointer"
            >
              <MoveVertical className="size-3" />
              <span className="hidden sm:inline">Reposition</span>
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              data-testid="cover-remove-btn"
              aria-label="Remove cover"
              title="Remove cover"
              onClick={onRemove}
              className="rounded-md p-1 text-white/85 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
