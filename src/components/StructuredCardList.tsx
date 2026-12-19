import { useMemo, useState, type CSSProperties } from 'react'
import { Check, X } from 'lucide-react'
import { FormattedText } from '@/components/FormattedText'
import { stripBlockPrefix } from '@/lib/markdownParser'
import { getRemColorConfig } from '@/lib/remAppearance'
import {
  groupOrderedSteps,
  parseStructuredItems,
  type StructuredCardVariant,
} from '@/lib/structuredCard'
import { cn } from '@/lib/utils'
import type { RemColor, StructuredCardItem } from '@/types/domain'

interface StructuredCardListProps {
  items?: StructuredCardItem[] | null
  fallbackText: string
  variant: StructuredCardVariant
  revealedStepCount?: number
  hiddenPreview?: boolean
  checkable?: boolean
  selectionMode?: 'missed' | 'recalled'
  missedItemIds?: ReadonlySet<string>
  onToggleMissedItem?: (remId: string) => void
  onClearMissedItems?: () => void
  recalledContextIds?: ReadonlySet<string>
  previouslyMissedIds?: ReadonlySet<string>
  statusHint?: string
  compact?: boolean
  accentColor?: RemColor | null
}

const SKELETON_WIDTHS = ['w-36', 'w-48', 'w-28', 'w-40', 'w-32', 'w-44']

function IndentGuides({ depth, offsetRem = 0.2 }: { depth: number; offsetRem?: number }) {
  if (depth <= 0) return null
  return (
    <>
      {Array.from({ length: depth }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          data-indent-guide={i + 1}
          style={{
            left: `calc(${i} * var(--structured-indent-step, 1.25rem) + ${offsetRem}rem)`,
          }}
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-border/75"
        />
      ))}
    </>
  )
}

function GeometricBullet({ depth, dotClass }: { depth: number; dotClass?: string }) {
  if (depth === 0) {
    return (
      <span
        aria-hidden="true"
        data-bullet-depth="0"
        className={cn(
          'mt-[0.55em] size-1.5 rounded-full shrink-0 select-none',
          dotClass ?? 'bg-primary/75',
        )}
      />
    )
  }
  if (depth === 1) {
    return (
      <span
        aria-hidden="true"
        data-bullet-depth="1"
        className="mt-[0.55em] size-1.5 rounded-full border border-muted-foreground/80 shrink-0 select-none"
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      data-bullet-depth={String(depth)}
      className="mt-[0.55em] size-1.5 rounded-[2px] bg-muted-foreground/60 shrink-0 select-none"
    />
  )
}

export function StructuredCardList({
  items,
  fallbackText,
  variant,
  revealedStepCount,
  hiddenPreview = false,
  checkable = false,
  selectionMode = 'missed',
  missedItemIds,
  onToggleMissedItem,
  onClearMissedItems,
  recalledContextIds,
  previouslyMissedIds,
  statusHint,
  compact = false,
  accentColor = null,
}: StructuredCardListProps) {
  const colorCfg = getRemColorConfig(accentColor)
  const topBulletDotClass = colorCfg ? cn(colorCfg.swatchClass, 'opacity-85') : undefined
  const resolved = useMemo(
    () => parseStructuredItems(items, fallbackText),
    [items, fallbackText],
  )
  const [checkedByScope, setCheckedByScope] = useState<
    Record<string, Record<string, boolean>>
  >({})

  const scopeKey = useMemo(
    () =>
      `${variant}:${Boolean(hiddenPreview)}:${resolved.map((i) => i.remId).join('|')}`,
    [variant, hiddenPreview, resolved],
  )

  if (resolved.length === 0) {
    return (
      <FormattedText
        text={fallbackText}
        interactive={false}
        compact={compact}
      />
    )
  }

  const spaceClass = compact ? 'space-y-1.5 text-sm' : 'space-y-2'
  const minDepth = resolved.reduce(
    (min, item) => Math.min(min, item.depth),
    resolved[0]?.depth ?? 0,
  )

  if (variant === 'ordered_list') {
    const groups = groupOrderedSteps(resolved)

    return (
      <ol className={spaceClass} data-structured-list="ordered_list">
        {groups.map((group) => {
          const isStepRevealed =
            revealedStepCount === undefined || group.stepIndex < revealedStepCount

          if (!isStepRevealed) {
            return (
              <li
                key={`step-${group.stepNumber}`}
                className="flex items-center gap-2.5 text-muted-foreground/60 select-none"
                data-hidden-step={group.stepNumber}
              >
                <span className="size-5 rounded-full border border-dashed border-border bg-muted/50 font-mono text-[11px] font-medium tabular-nums flex items-center justify-center shrink-0">
                  {group.stepNumber}
                </span>
                <span
                  className={cn(
                    'inline-block h-2.5 rounded-full bg-muted/75',
                    SKELETON_WIDTHS[group.stepIndex % SKELETON_WIDTHS.length],
                  )}
                />
              </li>
            )
          }

          return (
            <li
              key={`step-${group.stepNumber}`}
              className={cn(
                'space-y-1.5',
                revealedStepCount !== undefined && 'study-reveal-enter',
              )}
              data-revealed-step={group.stepNumber}
            >
              {group.rows.map((row, rowIdx) => {
                const subDepth = Math.max(0, row.depth - minDepth)
                if (rowIdx === 0) {
                  return (
                    <div key={row.remId} className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          'size-5 rounded-full font-mono text-[11px] font-semibold tabular-nums flex items-center justify-center mt-0.5 shrink-0',
                          colorCfg?.stepBadgeClass ?? 'bg-primary/12 text-primary',
                        )}
                      >
                        {group.stepNumber}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 flex-1',
                          group.rows.length > 1 && 'font-medium text-foreground',
                        )}
                      >
                        <FormattedText
                          text={stripBlockPrefix(row.text)}
                          interactive={false}
                          compact={compact}
                        />
                      </span>
                    </div>
                  )
                }
                return (
                  <div
                    key={row.remId}
                    data-structured-sub-depth={subDepth}
                    className="relative flex items-start gap-2.5 text-[0.94em] text-foreground/85"
                    style={
                      {
                        '--structured-sub-depth': String(subDepth),
                        paddingLeft: `${subDepth * 1.25 + 1.5}rem`,
                      } as CSSProperties
                    }
                  >
                    <IndentGuides depth={subDepth} offsetRem={0.625} />
                    <GeometricBullet depth={subDepth} dotClass={topBulletDotClass} />
                    <span className="min-w-0 flex-1 break-words">
                      <FormattedText
                        text={stripBlockPrefix(row.text)}
                        interactive={false}
                        compact={compact}
                      />
                    </span>
                  </div>
                )
              })}
            </li>
          )
        })}
      </ol>
    )
  }

  const checkedMap = checkedByScope[scopeKey] ?? {}
  const isControlledMissed =
    selectionMode === 'missed' && missedItemIds !== undefined
  const isItemSelected = (remId: string) =>
    isControlledMissed ? missedItemIds.has(remId) : Boolean(checkedMap[remId])
  const selectedCount = resolved.filter((item) =>
    isItemSelected(item.remId),
  ).length

  function handleToggleItem(remId: string) {
    if (selectionMode === 'missed' && onToggleMissedItem) {
      onToggleMissedItem(remId)
      return
    }
    setCheckedByScope((prev) => {
      const current = prev[scopeKey] ?? {}
      return {
        ...prev,
        [scopeKey]: {
          ...current,
          [remId]: !current[remId],
        },
      }
    })
  }

  function handleClearItems() {
    if (selectionMode === 'missed' && onClearMissedItems) {
      onClearMissedItems()
      return
    }
    setCheckedByScope((prev) => ({
      ...prev,
      [scopeKey]: {},
    }))
  }

  const hasRecalledContext = Boolean(
    recalledContextIds &&
      recalledContextIds.size > 0 &&
      resolved.some((item) => recalledContextIds.has(item.remId)),
  )
  const maxHiddenRows = 6
  const showAllHidden = hasRecalledContext || resolved.length <= maxHiddenRows
  const visibleItems =
    hiddenPreview && !showAllHidden
      ? resolved.slice(0, maxHiddenRows)
      : resolved
  const hiddenOverflowCount = resolved.length - visibleItems.length

  return (
    <div className="space-y-2">
      {!hiddenPreview && checkable && variant === 'multiline' && (
        <div
          data-testid="list-selfcheck-status"
          className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground"
        >
          <span>
            {selectionMode === 'missed'
              ? 'Tap any item you missed'
              : 'Tap items you recalled'}
          </span>
          <div className="flex items-center gap-2 font-medium tabular-nums">
            {selectionMode === 'missed' ? (
              <>
                {statusHint && (
                  <span className="font-normal text-muted-foreground">
                    {statusHint}
                  </span>
                )}
                <span
                  className={cn(
                    selectedCount > 0
                      ? 'text-destructive'
                      : 'text-emerald-600 dark:text-emerald-400',
                  )}
                >
                  {selectedCount === 0
                    ? 'All recalled'
                    : `${selectedCount} missed`}
                </span>
                {selectedCount > 0 &&
                  (onClearMissedItems || !isControlledMissed) && (
                    <button
                      type="button"
                      data-testid="list-clear-missed-btn"
                      onClick={handleClearItems}
                      className="text-[11px] underline decoration-dotted underline-offset-2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
              </>
            ) : (
              <span>
                {selectedCount} / {resolved.length} checked
              </span>
            )}
          </div>
        </div>
      )}

      <ul className={cn('relative', spaceClass)} data-structured-list={variant}>
        {visibleItems.map((item, idx) => {
          const normalizedDepth = Math.max(0, item.depth - minDepth)
          const nextItem = resolved[idx + 1]
          const hasChildren =
            nextItem !== undefined && nextItem.depth > item.depth
          const isSelected = isItemSelected(item.remId)
          const isContextRecalled = Boolean(recalledContextIds?.has(item.remId))
          const wasPreviouslyMissed = Boolean(
            previouslyMissedIds?.has(item.remId),
          )

          if (hiddenPreview) {
            const widthClass =
              SKELETON_WIDTHS[(idx + item.depth) % SKELETON_WIDTHS.length]

            if (hasRecalledContext && isContextRecalled) {
              return (
                <li
                  key={item.remId}
                  data-context-item={item.remId}
                  data-structured-depth={item.depth}
                  className="relative flex items-start gap-2.5 text-muted-foreground/75"
                  style={
                    {
                      '--structured-depth': String(item.depth),
                      paddingLeft: `${item.depth * 1.25}rem`,
                    } as CSSProperties
                  }
                >
                  <IndentGuides depth={normalizedDepth} offsetRem={0.2} />
                  <Check
                    aria-hidden="true"
                    className="mt-[0.35em] size-3.5 text-emerald-500/80 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <FormattedText
                      text={stripBlockPrefix(item.text)}
                      interactive={false}
                      compact={compact}
                    />
                  </span>
                </li>
              )
            }

            return (
              <li
                key={item.remId}
                data-hidden-item={item.remId}
                data-structured-depth={item.depth}
                className="relative flex items-center gap-2.5 select-none"
                style={
                  {
                    '--structured-depth': String(item.depth),
                    paddingLeft: `${item.depth * 1.25}rem`,
                  } as CSSProperties
                }
              >
                <IndentGuides depth={normalizedDepth} offsetRem={0.2} />
                <div className="flex items-center gap-2.5 py-0.5">
                  <GeometricBullet
                    depth={item.depth}
                    dotClass={
                      hasRecalledContext
                        ? 'bg-amber-500/85'
                        : topBulletDotClass
                    }
                  />
                  <span
                    className={cn(
                      'inline-block h-2.5 rounded-full',
                      hasRecalledContext
                        ? 'bg-amber-500/25 border border-dashed border-amber-500/45'
                        : 'bg-muted/80',
                      widthClass,
                    )}
                  />
                </div>
              </li>
            )
          }

          return (
            <li
              key={item.remId}
              data-revealed-item={item.remId}
              data-structured-depth={item.depth}
              className="relative flex items-start gap-2.5"
              style={
                {
                  '--structured-depth': String(item.depth),
                  paddingLeft: `${item.depth * 1.25}rem`,
                } as CSSProperties
              }
            >
              <IndentGuides depth={normalizedDepth} offsetRem={0.2} />
              {checkable && variant === 'multiline' ? (
                <button
                  type="button"
                  aria-pressed={isSelected}
                  data-check-item={item.remId}
                  data-missed-item={
                    selectionMode === 'missed' && isSelected ? 'true' : undefined
                  }
                  onClick={() => handleToggleItem(item.remId)}
                  className={cn(
                    'flex items-start gap-2.5 text-left w-full rounded-md px-1.5 py-1.5 sm:py-0.5 -mx-1.5 transition-colors cursor-pointer',
                    selectionMode === 'missed'
                      ? isSelected
                        ? 'bg-destructive/10 text-foreground'
                        : isContextRecalled
                          ? 'text-muted-foreground/80 hover:bg-accent/40'
                          : 'hover:bg-accent/40'
                      : isSelected
                        ? (colorCfg?.checkedRowBgClass ?? 'bg-emerald-500/10')
                        : 'hover:bg-accent/40',
                  )}
                >
                  {selectionMode === 'missed' ? (
                    <span
                      className={cn(
                        'mt-0.5 sm:mt-1 size-5 sm:size-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                        isSelected
                          ? 'border-destructive bg-destructive text-destructive-foreground'
                          : isContextRecalled
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'border-muted-foreground/35 bg-background text-transparent',
                      )}
                    >
                      {isSelected ? (
                        <X className="size-3 stroke-[2.5]" />
                      ) : isContextRecalled ? (
                        <Check className="size-3 stroke-[2.5]" />
                      ) : null}
                    </span>
                  ) : (
                    <span
                      className={cn(
                        'mt-0.5 sm:mt-1 size-5 sm:size-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                        isSelected
                          ? (colorCfg?.checkedBoxClass ??
                              'border-emerald-500 bg-emerald-500 text-white')
                          : 'border-muted-foreground/45 bg-background',
                      )}
                    >
                      {isSelected && <Check className="size-3 stroke-[2.5]" />}
                    </span>
                  )}
                  <span
                    className={cn(
                      'min-w-0 flex-1',
                      item.depth === 0 && hasChildren
                        ? 'font-medium text-foreground'
                        : item.depth > 0
                          ? 'text-[0.94em] text-foreground/85'
                          : 'text-foreground/95',
                      selectionMode === 'missed' &&
                        !isSelected &&
                        isContextRecalled &&
                        'text-muted-foreground',
                      selectionMode === 'recalled' &&
                        isSelected &&
                        'text-foreground',
                    )}
                  >
                    <FormattedText
                      text={stripBlockPrefix(item.text)}
                      interactive={false}
                      compact={compact}
                    />
                  </span>
                  {selectionMode === 'missed' &&
                    wasPreviouslyMissed &&
                    !isSelected && (
                      <span className="mt-0.5 shrink-0 rounded-full border border-amber-500/35 bg-amber-500/10 px-1.5 py-0 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        Target
                      </span>
                    )}
                </button>
              ) : (
                <>
                  <GeometricBullet depth={item.depth} dotClass={topBulletDotClass} />
                  <span
                    className={cn(
                      'min-w-0 flex-1',
                      item.depth === 0 && hasChildren
                        ? 'font-medium text-foreground'
                        : item.depth > 0
                          ? 'text-[0.94em] text-foreground/85'
                          : 'text-foreground/95',
                    )}
                  >
                    <FormattedText
                      text={stripBlockPrefix(item.text)}
                      interactive={false}
                      compact={compact}
                    />
                  </span>
                </>
              )}
            </li>
          )
        })}

        {hiddenOverflowCount > 0 && (
          <li className="text-[11px] text-muted-foreground pl-4 select-none">
            +{hiddenOverflowCount} more point{hiddenOverflowCount === 1 ? '' : 's'}
          </li>
        )}
      </ul>
    </div>
  )
}
