import { useEffect, useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Brain,
  ChevronRight,
  Folder,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
  X,
} from 'lucide-react'
import { RemIcon } from '@/components/RemIcon'
import {
  BufferedNumberInput,
  SegmentedControl,
  SettingRow,
  SettingsGroup,
  SettingsSelect,
  SettingsSlider,
} from '@/components/settings/SettingsPrimitives'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { setRemDeckDisabled, updateRemSettings } from '@/db/remRepository'
import { isAiConfigured } from '@/lib/ai/config'
import type { AiCardGenStyle } from '@/lib/ai/prompts'
import type { AiProviderConfig } from '@/lib/ai/types'
import { simulateSchedulerPreview } from '@/lib/fsrsEngine'
import { LOCALE_OPTIONS } from '@/lib/i18n'
import {
  buildRemByIdMap,
  collectSettingsChain,
  countRemSettingsOverrides,
  normalizeRemSettings,
  resolveAiSettingsForRem,
  resolveEditorSettingsForRem,
  resolveSchedulerSettingsForRem,
  resolveStudySettingsForRem,
  type SettingSource,
} from '@/lib/remSettings'
import type { SettingsTabId } from '@/lib/settingsSearchIndex'
import {
  BULLET_DOTS_OPTIONS,
  INSERT_TOOLBAR_OPTIONS,
  OUTLINER_INDENT_VARS,
  SCHEDULER_PRESETS,
  inspectCustomWeights,
  parseStepUnits,
  type AppSettings,
  type BulletDotsMode,
  type EditorDensity,
  type InsertToolbarMode,
  type LeechAction,
  type NewReviewMix,
  type OutlinerIndent,
  type ReviewOrder,
  type SchedulerSettings,
} from '@/lib/settingsStore'
import { getFontOptionsForCategory } from '@/lib/theme/fonts'
import { getDeckDisabledState } from '@/lib/tree'
import { cn } from '@/lib/utils'
import type {
  Rem,
  RemAiResponseLanguage,
  RemAiSettingsOverride,
  RemAiTutorStyle,
  RemEditorSettingsOverride,
  RemSchedulerSettingsOverride,
  RemSettings,
} from '@/types/domain'

export interface RemSettingsModalProps {
  open: boolean
  rem: Rem | null
  allRems: Rem[]
  settings: AppSettings
  aiConfig: AiProviderConfig
  onClose: () => void
  onOpenGlobalSettings?: (tab: SettingsTabId) => void
}

type RemSettingsTabId = 'scheduling' | 'ai' | 'study_editor'

const REVIEW_ORDER_LABELS: Record<ReviewOrder, string> = {
  random: 'Random',
  document_order: 'In document order',
  due_oldest: 'Oldest due first',
  shortest_interval: 'Shortest interval first',
}

const NEW_REVIEW_MIX_LABELS: Record<NewReviewMix, string> = {
  reviews_first: 'Reviews first',
  new_first: 'New cards first',
  interleave: 'Interleave evenly',
}

const LEECH_ACTION_LABELS: Record<LeechAction, string> = {
  suspend: 'Suspend card',
  warn: 'Warn only',
}

const TUTOR_STYLE_LABELS: Record<RemAiTutorStyle, string> = {
  socratic: 'Socratic',
  concise: 'Concise',
  detailed: 'Detailed',
}

const CARD_GEN_STYLE_LABELS: Record<AiCardGenStyle, string> = {
  mixed: 'Balanced (mixed)',
  basic: 'Basic (:: / <>)',
  cloze: 'Cloze ({{c1::...}})',
  multiline: 'Multiline / List',
}

const DENSITY_LABELS: Record<EditorDensity, string> = {
  compact: 'Compact',
  comfortable: 'Comfortable',
  large: 'Large',
}

const MAX_WIDTH_LABELS: Record<number, string> = {
  640: 'Narrow (640px)',
  768: 'Standard (768px)',
  960: 'Wide (960px)',
  0: 'Full width',
}

function formatResponseLanguageLabel(
  value: RemAiResponseLanguage,
  appLanguage: AppSettings['language'],
): string {
  if (value === 'auto') {
    const appLoc = LOCALE_OPTIONS.find((l) => l.code === appLanguage)
    return `Match app (${appLoc?.nativeName ?? appLanguage})`
  }
  const loc = LOCALE_OPTIONS.find((l) => l.code === value)
  return loc ? `${loc.nativeName} (${loc.code.toUpperCase()})` : value
}

function formatInheritOption(
  inheritedSource: SettingSource,
  formattedValue: string,
): string {
  if (inheritedSource.kind === 'ancestor') {
    return `Inherit from "${inheritedSource.remTitle}" (${formattedValue})`
  }
  return `Inherit global (${formattedValue})`
}

function OverrideBadge({
  source,
  label,
  onReset,
}: {
  source: SettingSource
  label: string
  onReset: () => void
}) {
  if (source.kind === 'self') {
    return (
      <span className="inline-flex items-center gap-1">
        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
          Custom
        </span>
        <button
          type="button"
          onClick={onReset}
          title={`Reset ${label} to inherited`}
          aria-label={`Reset ${label} to inherited`}
          className="inline-flex items-center justify-center rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <RotateCcw className="size-3" />
        </button>
      </span>
    )
  }

  if (source.kind === 'ancestor') {
    return (
      <span
        title={`Inherited from ${source.remTitle}`}
        className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground max-w-36 truncate"
      >
        From &ldquo;{source.remTitle}&rdquo;
      </span>
    )
  }

  return null
}

function hasAdvancedSchedulerOverrides(
  sched: RemSchedulerSettingsOverride | undefined,
): boolean {
  if (!sched) return false
  return (
    sched.enableShortTerm !== undefined ||
    sched.learningSteps !== undefined ||
    sched.relearningSteps !== undefined ||
    sched.maximumInterval !== undefined ||
    sched.enableFuzz !== undefined ||
    sched.leechThreshold !== undefined ||
    sched.leechAction !== undefined ||
    sched.customWeights !== undefined
  )
}

function RemSettingsModalBody({
  rem,
  allRems,
  settings,
  aiConfig,
  onClose,
  onOpenGlobalSettings,
}: {
  rem: Rem
  allRems: Rem[]
  settings: AppSettings
  aiConfig: AiProviderConfig
  onClose: () => void
  onOpenGlobalSettings?: (tab: SettingsTabId) => void
}) {
  const titleId = useId()
  const [draft, setDraft] = useState<RemSettings>(
    () => normalizeRemSettings(rem.settings) ?? {},
  )
  const [deckDisabledDraft, setDeckDisabledDraft] = useState<boolean>(() =>
    Boolean(rem.deckDisabled),
  )
  const [tab, setTab] = useState<RemSettingsTabId>('scheduling')
  const [showAdvanced, setShowAdvanced] = useState<boolean>(() =>
    hasAdvancedSchedulerOverrides(rem.settings?.scheduler),
  )
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  const isFolder = rem.type === 'folder'
  const remTitle =
    rem.content.trim() || (isFolder ? 'Untitled Folder' : 'Untitled Document')

  const simulatedRems = useMemo(() => {
    const normalized = normalizeRemSettings(draft)
    return allRems.map((r) =>
      r.id === rem.id ? { ...r, settings: normalized } : r,
    )
  }, [allRems, rem.id, draft])

  const inheritedRems = useMemo(
    () =>
      allRems.map((r) => (r.id === rem.id ? { ...r, settings: null } : r)),
    [allRems, rem.id],
  )

  const simById = useMemo(() => buildRemByIdMap(simulatedRems), [simulatedRems])
  const inhById = useMemo(() => buildRemByIdMap(inheritedRems), [inheritedRems])

  const resolvedScheduler = useMemo(
    () =>
      resolveSchedulerSettingsForRem(
        simulatedRems,
        rem.id,
        settings.scheduler,
        simById,
      ),
    [simulatedRems, rem.id, settings.scheduler, simById],
  )
  const inheritedScheduler = useMemo(
    () =>
      resolveSchedulerSettingsForRem(
        inheritedRems,
        rem.id,
        settings.scheduler,
        inhById,
      ),
    [inheritedRems, rem.id, settings.scheduler, inhById],
  )

  const resolvedAi = useMemo(
    () => resolveAiSettingsForRem(simulatedRems, rem.id, aiConfig, simById),
    [simulatedRems, rem.id, aiConfig, simById],
  )
  const inheritedAi = useMemo(
    () => resolveAiSettingsForRem(inheritedRems, rem.id, aiConfig, inhById),
    [inheritedRems, rem.id, aiConfig, inhById],
  )

  const resolvedStudy = useMemo(
    () => resolveStudySettingsForRem(simulatedRems, rem.id, false, simById),
    [simulatedRems, rem.id, simById],
  )
  const inheritedStudy = useMemo(
    () => resolveStudySettingsForRem(inheritedRems, rem.id, false, inhById),
    [inheritedRems, rem.id, inhById],
  )

  const resolvedEditor = useMemo(
    () =>
      resolveEditorSettingsForRem(
        simulatedRems,
        rem.id,
        settings.appearance,
        simById,
      ),
    [simulatedRems, rem.id, settings.appearance, simById],
  )
  const inheritedEditor = useMemo(
    () =>
      resolveEditorSettingsForRem(
        inheritedRems,
        rem.id,
        settings.appearance,
        inhById,
      ),
    [inheritedRems, rem.id, settings.appearance, inhById],
  )

  const chain = useMemo(
    () => collectSettingsChain(allRems, rem.id),
    [allRems, rem.id],
  )
  const disabledState = useMemo(
    () => getDeckDisabledState(allRems, rem.id),
    [allRems, rem.id],
  )

  const counts = useMemo(() => countRemSettingsOverrides(draft), [draft])
  const preview = useMemo(
    () => simulateSchedulerPreview(resolvedScheduler.settings),
    [resolvedScheduler.settings],
  )
  const learningValid = useMemo(
    () => parseStepUnits(resolvedScheduler.settings.learningSteps).length > 0,
    [resolvedScheduler.settings.learningSteps],
  )
  const relearningValid = useMemo(
    () => parseStepUnits(resolvedScheduler.settings.relearningSteps).length > 0,
    [resolvedScheduler.settings.relearningSteps],
  )
  const weightInfo = useMemo(
    () => inspectCustomWeights(resolvedScheduler.settings.customWeights),
    [resolvedScheduler.settings.customWeights],
  )

  const editorFontOptions = useMemo(
    () => getFontOptionsForCategory('editor'),
    [],
  )
  const aiConfigured = isAiConfigured(aiConfig)

  function patchScheduler(patch: Partial<RemSchedulerSettingsOverride>) {
    setDraft((prev) => {
      const nextSched = { ...(prev.scheduler ?? {}), ...patch }
      for (const k of Object.keys(nextSched) as Array<
        keyof RemSchedulerSettingsOverride
      >) {
        if (nextSched[k] === undefined) delete nextSched[k]
      }
      return {
        ...prev,
        scheduler: Object.keys(nextSched).length > 0 ? nextSched : undefined,
      }
    })
  }

  function patchAi(patch: Partial<RemAiSettingsOverride>) {
    setDraft((prev) => {
      const nextAi = { ...(prev.ai ?? {}), ...patch }
      for (const k of Object.keys(nextAi) as Array<keyof RemAiSettingsOverride>) {
        if (nextAi[k] === undefined) delete nextAi[k]
      }
      return {
        ...prev,
        ai: Object.keys(nextAi).length > 0 ? nextAi : undefined,
      }
    })
  }

  function patchStudy(typeAnswerMode: boolean | undefined) {
    setDraft((prev) => ({
      ...prev,
      study:
        typeAnswerMode === undefined ? undefined : { typeAnswerMode },
    }))
  }

  function patchEditor(patch: Partial<RemEditorSettingsOverride>) {
    setDraft((prev) => {
      const nextEditor = { ...(prev.editor ?? {}), ...patch }
      for (const k of Object.keys(nextEditor) as Array<
        keyof RemEditorSettingsOverride
      >) {
        if (nextEditor[k] === undefined) delete nextEditor[k]
      }
      return {
        ...prev,
        editor: Object.keys(nextEditor).length > 0 ? nextEditor : undefined,
      }
    })
  }

  const activePreset = useMemo(() => {
    const hasAnyPresetOverride =
      draft.scheduler?.requestRetention !== undefined ||
      draft.scheduler?.enableShortTerm !== undefined ||
      draft.scheduler?.learningSteps !== undefined ||
      draft.scheduler?.relearningSteps !== undefined ||
      draft.scheduler?.burySiblings !== undefined

    if (!hasAnyPresetOverride) return '__inherit__'

    const matched = SCHEDULER_PRESETS.find((preset) =>
      Object.entries(preset.patch).every(
        ([key, val]) =>
          resolvedScheduler.settings[key as keyof SchedulerSettings] === val,
      ),
    )
    return matched?.id ?? '__custom__'
  }, [draft.scheduler, resolvedScheduler.settings])

  const retentionPercent = Math.round(
    resolvedScheduler.settings.requestRetention * 100,
  )
  const goodAfterFirst = preview.goodPath[1]?.interval

  async function handleSave() {
    if (saving) return
    setSaving(true)
    try {
      await updateRemSettings(rem.id, draft)
      if (deckDisabledDraft !== Boolean(rem.deckDisabled)) {
        await setRemDeckDisabled(rem.id, deckDisabledDraft)
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const studyEditorOverrideCount = counts.study + counts.editor

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="rem-settings-modal"
        className="w-full h-full sm:h-auto sm:max-h-[88dvh] sm:max-w-2xl sm:rounded-2xl border-0 sm:border bg-background text-foreground shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b px-4 sm:px-5 py-3.5 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="size-8 rounded-lg border bg-card flex items-center justify-center shrink-0 mt-0.5">
              {isFolder ? (
                <Folder className="size-4 text-muted-foreground" />
              ) : (
                <RemIcon rem={rem} className="size-4" />
              )}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id={titleId}
                  className="text-sm font-semibold tracking-tight truncate max-w-xs sm:max-w-md"
                >
                  {remTitle}
                </h2>
                <span className="rounded-full border bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {isFolder ? 'Folder Settings' : 'Deck Settings'}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                Global defaults
                {chain.map((c) => ` → ${c.content.trim() || 'Untitled'}`).join('')}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close folder or deck settings"
            onClick={onClose}
            className="inline-flex items-center justify-center size-9 sm:size-8 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b px-4 sm:px-5 py-2 bg-card/30 shrink-0">
          <div
            role="tablist"
            aria-label="Folder and deck settings sections"
            className="grid grid-cols-3 gap-1 rounded-lg border bg-muted/50 p-1"
          >
            {(
              [
                {
                  id: 'scheduling',
                  label: 'Scheduling',
                  icon: <Brain className="size-3.5 shrink-0" />,
                  count: counts.scheduler,
                },
                {
                  id: 'ai',
                  label: 'AI',
                  icon: <Sparkles className="size-3.5 shrink-0" />,
                  count: counts.ai,
                },
                {
                  id: 'study_editor',
                  label: 'Study & Editor',
                  icon: <Type className="size-3.5 shrink-0" />,
                  count: studyEditorOverrideCount,
                },
              ] as const
            ).map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer min-w-0',
                    active
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                  )}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                  {item.count > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0 text-[10px] font-semibold tabular-nums shrink-0',
                        active
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-primary/15 text-primary',
                      )}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {tab === 'scheduling' && (
            <div className="space-y-5">
              <SettingsGroup
                title="FSRS Scheduling"
                description={
                  isFolder
                    ? 'Applies to all decks inside this folder unless overridden.'
                    : 'Overrides parent folder and global scheduling defaults for this deck.'
                }
              >
                <SettingRow
                  label="Scheduler Preset"
                  htmlFor="rem-sched-preset"
                  description="Quickly apply a preset or inherit from parent."
                >
                  <SettingsSelect
                    id="rem-sched-preset"
                    aria-label="Scheduler Preset"
                    value={activePreset}
                    onChange={(e) => {
                      const val = e.target.value
                      if (val === '__inherit__') {
                        patchScheduler({
                          requestRetention: undefined,
                          enableShortTerm: undefined,
                          learningSteps: undefined,
                          relearningSteps: undefined,
                          burySiblings: undefined,
                        })
                        return
                      }
                      const found = SCHEDULER_PRESETS.find((p) => p.id === val)
                      if (found) {
                        patchScheduler({
                          requestRetention: found.patch.requestRetention,
                          enableShortTerm: found.patch.enableShortTerm,
                          learningSteps: found.patch.learningSteps,
                          relearningSteps: found.patch.relearningSteps,
                          burySiblings: found.patch.burySiblings,
                        })
                      }
                    }}
                  >
                    <option value="__inherit__">Inherit default</option>
                    {SCHEDULER_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                    {activePreset === '__custom__' && (
                      <option value="__custom__">Custom overrides</option>
                    )}
                  </SettingsSelect>
                </SettingRow>

                <div className="px-3.5 py-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="rem-sched-retention"
                          className="text-xs font-medium text-foreground"
                        >
                          Target Retention
                        </label>
                        <OverrideBadge
                          source={resolvedScheduler.sources.requestRetention}
                          label="target retention"
                          onReset={() =>
                            patchScheduler({ requestRetention: undefined })
                          }
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Desired recall probability when cards become due (75%–97%).
                      </p>
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-foreground shrink-0 pt-0.5">
                      {retentionPercent}%
                    </span>
                  </div>

                  <SettingsSlider
                    id="rem-sched-retention"
                    aria-label="Target Retention"
                    min={75}
                    max={97}
                    step={1}
                    value={retentionPercent}
                    onValueChange={(nextPct) =>
                      patchScheduler({ requestRetention: nextPct / 100 })
                    }
                  />

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-background/70 px-3 py-2 text-[11px] text-muted-foreground">
                    <span className="font-medium text-foreground/80">
                      New card preview:
                    </span>
                    {preview.firstReview.map((item) => (
                      <span key={item.label} className="tabular-nums">
                        {item.label}{' '}
                        <span className="text-foreground font-medium">
                          {item.interval}
                        </span>
                      </span>
                    ))}
                    {goodAfterFirst && (
                      <span className="tabular-nums text-muted-foreground/80">
                        · 2nd Good{' '}
                        <span className="text-foreground font-medium">
                          {goodAfterFirst}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </SettingsGroup>

              <SettingsGroup title="Daily Limits & Queue">
                <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="rem-sched-daily-new"
                        className="text-xs font-medium text-foreground"
                      >
                        New cards / day
                      </label>
                      <OverrideBadge
                        source={resolvedScheduler.sources.dailyNewLimit}
                        label="new cards per day"
                        onReset={() =>
                          patchScheduler({ dailyNewLimit: undefined })
                        }
                      />
                    </div>
                    <BufferedNumberInput
                      id="rem-sched-daily-new"
                      min={0}
                      max={9999}
                      value={resolvedScheduler.settings.dailyNewLimit}
                      onCommit={(v) => {
                        const nextVal = Math.round(v)
                        if (
                          draft.scheduler?.dailyNewLimit !== undefined ||
                          nextVal !== inheritedScheduler.settings.dailyNewLimit
                        ) {
                          patchScheduler({ dailyNewLimit: nextVal })
                        }
                      }}
                    />
                    <span className="block text-[11px] text-muted-foreground">
                      0 for unlimited (independent bucket when overridden)
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="rem-sched-daily-review"
                        className="text-xs font-medium text-foreground"
                      >
                        Max reviews / day
                      </label>
                      <OverrideBadge
                        source={resolvedScheduler.sources.dailyReviewLimit}
                        label="max reviews per day"
                        onReset={() =>
                          patchScheduler({ dailyReviewLimit: undefined })
                        }
                      />
                    </div>
                    <BufferedNumberInput
                      id="rem-sched-daily-review"
                      min={0}
                      max={9999}
                      value={resolvedScheduler.settings.dailyReviewLimit}
                      onCommit={(v) => {
                        const nextVal = Math.round(v)
                        if (
                          draft.scheduler?.dailyReviewLimit !== undefined ||
                          nextVal !==
                            inheritedScheduler.settings.dailyReviewLimit
                        ) {
                          patchScheduler({ dailyReviewLimit: nextVal })
                        }
                      }}
                    />
                    <span className="block text-[11px] text-muted-foreground">
                      0 for unlimited
                    </span>
                  </div>
                </div>

                <SettingRow
                  label="Queue Order"
                  htmlFor="rem-sched-order"
                  badge={
                    <OverrideBadge
                      source={resolvedScheduler.sources.reviewOrder}
                      label="queue order"
                      onReset={() => patchScheduler({ reviewOrder: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-sched-order"
                    aria-label="Queue Order"
                    value={draft.scheduler?.reviewOrder ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchScheduler({
                        reviewOrder:
                          val === '__inherit__'
                            ? undefined
                            : (val as ReviewOrder),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedScheduler.sources.reviewOrder,
                        REVIEW_ORDER_LABELS[
                          inheritedScheduler.settings.reviewOrder
                        ],
                      )}
                    </option>
                    <option value="random">Random</option>
                    <option value="document_order">In document order</option>
                    <option value="due_oldest">Oldest due first</option>
                    <option value="shortest_interval">
                      Shortest interval first
                    </option>
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="New / Review Mix"
                  htmlFor="rem-sched-mix"
                  badge={
                    <OverrideBadge
                      source={resolvedScheduler.sources.newReviewMix}
                      label="new/review mix"
                      onReset={() => patchScheduler({ newReviewMix: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-sched-mix"
                    aria-label="New / Review Mix"
                    value={draft.scheduler?.newReviewMix ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchScheduler({
                        newReviewMix:
                          val === '__inherit__'
                            ? undefined
                            : (val as NewReviewMix),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedScheduler.sources.newReviewMix,
                        NEW_REVIEW_MIX_LABELS[
                          inheritedScheduler.settings.newReviewMix
                        ],
                      )}
                    </option>
                    <option value="reviews_first">Reviews first</option>
                    <option value="new_first">New cards first</option>
                    <option value="interleave">Interleave evenly</option>
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="Bury Siblings"
                  description="Hide cards from the same bullet until tomorrow."
                  badge={
                    <OverrideBadge
                      source={resolvedScheduler.sources.burySiblings}
                      label="bury siblings"
                      onReset={() => patchScheduler({ burySiblings: undefined })}
                    />
                  }
                >
                  <SegmentedControl
                    ariaLabel="Bury Siblings"
                    value={
                      draft.scheduler?.burySiblings === undefined
                        ? 'inherit'
                        : draft.scheduler.burySiblings
                          ? 'on'
                          : 'off'
                    }
                    onSelect={(val) =>
                      patchScheduler({
                        burySiblings:
                          val === 'inherit' ? undefined : val === 'on',
                      })
                    }
                    options={[
                      {
                        value: 'inherit',
                        label: `Inherit (${inheritedScheduler.settings.burySiblings ? 'On' : 'Off'})`,
                      },
                      { value: 'on', label: 'On' },
                      { value: 'off', label: 'Off' },
                    ]}
                  />
                </SettingRow>
              </SettingsGroup>

              {/* Collapsible Advanced FSRS */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer px-0.5"
                >
                  <ChevronRight
                    className={cn(
                      'size-3.5 transition-transform',
                      showAdvanced && 'rotate-90',
                    )}
                  />
                  <span>Advanced FSRS</span>
                </button>

                {showAdvanced && (
                  <SettingsGroup>
                    <SettingRow
                      label="Short-Term Learning Steps"
                      description="Use intra-day learning and relearning steps."
                      badge={
                        <OverrideBadge
                          source={resolvedScheduler.sources.enableShortTerm}
                          label="short-term steps"
                          onReset={() =>
                            patchScheduler({ enableShortTerm: undefined })
                          }
                        />
                      }
                    >
                      <SegmentedControl
                        ariaLabel="Short-Term Learning Steps"
                        value={
                          draft.scheduler?.enableShortTerm === undefined
                            ? 'inherit'
                            : draft.scheduler.enableShortTerm
                              ? 'on'
                              : 'off'
                        }
                        onSelect={(val) =>
                          patchScheduler({
                            enableShortTerm:
                              val === 'inherit' ? undefined : val === 'on',
                          })
                        }
                        options={[
                          {
                            value: 'inherit',
                            label: `Inherit (${inheritedScheduler.settings.enableShortTerm ? 'On' : 'Off'})`,
                          },
                          { value: 'on', label: 'On' },
                          { value: 'off', label: 'Off' },
                        ]}
                      />
                    </SettingRow>

                    <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
                          <span>Learning steps</span>
                          <OverrideBadge
                            source={resolvedScheduler.sources.learningSteps}
                            label="learning steps"
                            onReset={() =>
                              patchScheduler({ learningSteps: undefined })
                            }
                          />
                        </span>
                        <input
                          type="text"
                          value={
                            draft.scheduler?.learningSteps ??
                            resolvedScheduler.settings.learningSteps
                          }
                          onChange={(e) =>
                            patchScheduler({
                              learningSteps: e.target.value || undefined,
                            })
                          }
                          placeholder={inheritedScheduler.settings.learningSteps}
                          className={cn(
                            'w-full rounded-md border bg-background px-3 py-1.5 min-h-9 sm:min-h-8 text-xs font-mono outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            learningValid ? 'border-input' : 'border-destructive',
                          )}
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
                          <span>Relearning steps</span>
                          <OverrideBadge
                            source={resolvedScheduler.sources.relearningSteps}
                            label="relearning steps"
                            onReset={() =>
                              patchScheduler({ relearningSteps: undefined })
                            }
                          />
                        </span>
                        <input
                          type="text"
                          value={
                            draft.scheduler?.relearningSteps ??
                            resolvedScheduler.settings.relearningSteps
                          }
                          onChange={(e) =>
                            patchScheduler({
                              relearningSteps: e.target.value || undefined,
                            })
                          }
                          placeholder={
                            inheritedScheduler.settings.relearningSteps
                          }
                          className={cn(
                            'w-full rounded-md border bg-background px-3 py-1.5 min-h-9 sm:min-h-8 text-xs font-mono outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            relearningValid
                              ? 'border-input'
                              : 'border-destructive',
                          )}
                        />
                      </label>
                    </div>

                    <SettingRow
                      label="Maximum Interval (days)"
                      badge={
                        <OverrideBadge
                          source={resolvedScheduler.sources.maximumInterval}
                          label="maximum interval"
                          onReset={() =>
                            patchScheduler({ maximumInterval: undefined })
                          }
                        />
                      }
                    >
                      <BufferedNumberInput
                        aria-label="Maximum Interval (days)"
                        min={1}
                        max={36500}
                        value={resolvedScheduler.settings.maximumInterval}
                        onCommit={(v) => {
                          const nextVal = Math.round(v)
                          if (
                            draft.scheduler?.maximumInterval !== undefined ||
                            nextVal !==
                              inheritedScheduler.settings.maximumInterval
                          ) {
                            patchScheduler({ maximumInterval: nextVal })
                          }
                        }}
                        className="sm:w-32"
                      />
                    </SettingRow>

                    <SettingRow
                      label="Fuzz"
                      description="Add slight randomness to review intervals."
                      badge={
                        <OverrideBadge
                          source={resolvedScheduler.sources.enableFuzz}
                          label="fuzz"
                          onReset={() =>
                            patchScheduler({ enableFuzz: undefined })
                          }
                        />
                      }
                    >
                      <SegmentedControl
                        ariaLabel="Fuzz"
                        value={
                          draft.scheduler?.enableFuzz === undefined
                            ? 'inherit'
                            : draft.scheduler.enableFuzz
                              ? 'on'
                              : 'off'
                        }
                        onSelect={(val) =>
                          patchScheduler({
                            enableFuzz:
                              val === 'inherit' ? undefined : val === 'on',
                          })
                        }
                        options={[
                          {
                            value: 'inherit',
                            label: `Inherit (${inheritedScheduler.settings.enableFuzz ? 'On' : 'Off'})`,
                          },
                          { value: 'on', label: 'On' },
                          { value: 'off', label: 'Off' },
                        ]}
                      />
                    </SettingRow>

                    <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="rem-sched-leech-threshold"
                            className="text-xs font-medium text-foreground"
                          >
                            Leech threshold (lapses)
                          </label>
                          <OverrideBadge
                            source={resolvedScheduler.sources.leechThreshold}
                            label="leech threshold"
                            onReset={() =>
                              patchScheduler({ leechThreshold: undefined })
                            }
                          />
                        </div>
                        <BufferedNumberInput
                          id="rem-sched-leech-threshold"
                          min={0}
                          max={100}
                          value={resolvedScheduler.settings.leechThreshold}
                          onCommit={(v) => {
                            const nextVal = Math.round(v)
                            if (
                              draft.scheduler?.leechThreshold !== undefined ||
                              nextVal !==
                                inheritedScheduler.settings.leechThreshold
                            ) {
                              patchScheduler({ leechThreshold: nextVal })
                            }
                          }}
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="rem-sched-leech-action"
                            className="text-xs font-medium text-foreground"
                          >
                            Leech action
                          </label>
                          <OverrideBadge
                            source={resolvedScheduler.sources.leechAction}
                            label="leech action"
                            onReset={() =>
                              patchScheduler({ leechAction: undefined })
                            }
                          />
                        </div>
                        <SettingsSelect
                          id="rem-sched-leech-action"
                          aria-label="Leech action"
                          value={draft.scheduler?.leechAction ?? '__inherit__'}
                          onChange={(e) => {
                            const val = e.target.value
                            patchScheduler({
                              leechAction:
                                val === '__inherit__'
                                  ? undefined
                                  : (val as LeechAction),
                            })
                          }}
                        >
                          <option value="__inherit__">
                            {formatInheritOption(
                              inheritedScheduler.sources.leechAction,
                              LEECH_ACTION_LABELS[
                                inheritedScheduler.settings.leechAction
                              ],
                            )}
                          </option>
                          <option value="suspend">Suspend card</option>
                          <option value="warn">Warn only</option>
                        </SettingsSelect>
                      </div>
                    </div>

                    <div className="p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="rem-sched-weights"
                          className="text-xs font-medium text-foreground"
                        >
                          Custom FSRS weights
                        </label>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'text-[10px] font-medium',
                              weightInfo.valid
                                ? 'text-muted-foreground'
                                : 'text-destructive',
                            )}
                          >
                            {weightInfo.label}
                          </span>
                          <OverrideBadge
                            source={resolvedScheduler.sources.customWeights}
                            label="custom FSRS weights"
                            onReset={() =>
                              patchScheduler({ customWeights: undefined })
                            }
                          />
                        </div>
                      </div>
                      <textarea
                        id="rem-sched-weights"
                        rows={2}
                        value={
                          draft.scheduler?.customWeights ??
                          inheritedScheduler.settings.customWeights
                        }
                        onChange={(e) =>
                          patchScheduler({
                            customWeights: e.target.value || undefined,
                          })
                        }
                        placeholder="Comma-separated FSRS weights (17, 19, or 21 numbers)"
                        className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs font-mono outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
                      />
                    </div>
                  </SettingsGroup>
                )}
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <div className="space-y-5">
              {!aiConfigured && (
                <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">
                    Global AI provider is not enabled yet. You can still configure
                    preferences for this {isFolder ? 'folder' : 'deck'} now.
                  </span>
                  {onOpenGlobalSettings && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px] shrink-0"
                      onClick={() => onOpenGlobalSettings('ai')}
                    >
                      Open AI Settings
                    </Button>
                  )}
                </div>
              )}

              <SettingsGroup
                title="AI Tutor & Generation"
                description="Override AI language, style, and instructions for notes in this scope."
              >
                <SettingRow
                  label="Response Language"
                  htmlFor="rem-ai-language"
                  description="Language used by AI Tutor, card generator, Teach-Back, and semantic grading."
                  badge={
                    <OverrideBadge
                      source={resolvedAi.sources.responseLanguage}
                      label="AI response language"
                      onReset={() => patchAi({ responseLanguage: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-ai-language"
                    aria-label="AI Response Language"
                    value={draft.ai?.responseLanguage ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchAi({
                        responseLanguage:
                          val === '__inherit__'
                            ? undefined
                            : (val as RemAiResponseLanguage),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedAi.sources.responseLanguage,
                        formatResponseLanguageLabel(
                          inheritedAi.config.responseLanguage,
                          settings.language,
                        ),
                      )}
                    </option>
                    <option value="auto">
                      {formatResponseLanguageLabel('auto', settings.language)}
                    </option>
                    {LOCALE_OPTIONS.map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.nativeName} ({loc.code.toUpperCase()})
                      </option>
                    ))}
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="Tutor Style"
                  htmlFor="rem-ai-tutor-style"
                  description="How the AI Tutor guides explanations and hints."
                  badge={
                    <OverrideBadge
                      source={resolvedAi.sources.tutorStyle}
                      label="tutor style"
                      onReset={() => patchAi({ tutorStyle: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-ai-tutor-style"
                    aria-label="Tutor Style"
                    value={draft.ai?.tutorStyle ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchAi({
                        tutorStyle:
                          val === '__inherit__'
                            ? undefined
                            : (val as RemAiTutorStyle),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedAi.sources.tutorStyle,
                        TUTOR_STYLE_LABELS[inheritedAi.config.tutorStyle],
                      )}
                    </option>
                    <option value="socratic">Socratic</option>
                    <option value="concise">Concise</option>
                    <option value="detailed">Detailed</option>
                  </SettingsSelect>
                </SettingRow>

                <div className="p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="rem-ai-instructions"
                      className="text-xs font-medium text-foreground"
                    >
                      Custom AI Instructions
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {(draft.ai?.customInstructions ?? '').length}/1000
                      </span>
                      <OverrideBadge
                        source={resolvedAi.sources.customInstructions}
                        label="custom AI instructions"
                        onReset={() =>
                          patchAi({ customInstructions: undefined })
                        }
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Extra context or formatting rules appended to AI prompts for
                    this {isFolder ? 'folder' : 'deck'}.
                  </p>
                  <textarea
                    id="rem-ai-instructions"
                    rows={3}
                    maxLength={1000}
                    value={draft.ai?.customInstructions ?? ''}
                    onChange={(e) =>
                      patchAi({
                        customInstructions: e.target.value || undefined,
                      })
                    }
                    placeholder={
                      inheritedAi.customInstructions
                        ? `Inherited: ${inheritedAi.customInstructions}`
                        : 'e.g. "Include IPA transcription and one natural example sentence."'
                    }
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
                  />
                </div>

                <SettingRow
                  label="Default Card Generation Style"
                  htmlFor="rem-ai-cardgen-style"
                  description="Pre-selected style when generating flashcards with AI."
                  badge={
                    <OverrideBadge
                      source={resolvedAi.sources.defaultCardGenStyle}
                      label="default card generation style"
                      onReset={() =>
                        patchAi({ defaultCardGenStyle: undefined })
                      }
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-ai-cardgen-style"
                    aria-label="Default Card Generation Style"
                    value={draft.ai?.defaultCardGenStyle ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchAi({
                        defaultCardGenStyle:
                          val === '__inherit__'
                            ? undefined
                            : (val as AiCardGenStyle),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedAi.sources.defaultCardGenStyle,
                        CARD_GEN_STYLE_LABELS[inheritedAi.defaultCardGenStyle],
                      )}
                    </option>
                    <option value="mixed">Balanced (mixed)</option>
                    <option value="basic">Basic (:: / &lt;&gt;)</option>
                    <option value="cloze">Cloze ({'{{c1::...}}'})</option>
                    <option value="multiline">Multiline / List</option>
                  </SettingsSelect>
                </SettingRow>
              </SettingsGroup>
            </div>
          )}

          {tab === 'study_editor' && (
            <div className="space-y-5">
              <SettingsGroup title="Study">
                {disabledState.inheritedFrom ? (
                  <div className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-medium text-foreground">
                        Study status
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Disabled via parent folder &ldquo;
                        {disabledState.inheritedFrom.content || 'Untitled'}
                        &rdquo;.
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px] shrink-0"
                      onClick={() =>
                        void setRemDeckDisabled(
                          disabledState.inheritedFrom!.id,
                          false,
                        )
                      }
                    >
                      Enable &ldquo;
                      {disabledState.inheritedFrom.content || 'Untitled'}&rdquo;
                    </Button>
                  </div>
                ) : (
                  <SettingRow
                    label={isFolder ? 'Enable folder in study' : 'Enable deck in study'}
                    htmlFor="rem-study-enabled"
                    inlineControl
                    description={
                      isFolder
                        ? 'Include flashcards in this folder in study queues and stats.'
                        : 'Include flashcards in this deck in study queues and stats.'
                    }
                  >
                    <Switch
                      id="rem-study-enabled"
                      aria-label={
                        isFolder
                          ? 'Enable folder in study'
                          : 'Enable deck in study'
                      }
                      checked={!deckDisabledDraft}
                      onCheckedChange={(checked) =>
                        setDeckDisabledDraft(!checked)
                      }
                    />
                  </SettingRow>
                )}

                <SettingRow
                  label="Default Type-Answer Mode"
                  description="Start review sessions with a typed answer box (uses AI Judge if enabled)."
                  badge={
                    <OverrideBadge
                      source={resolvedStudy.sources.typeAnswerMode}
                      label="type-answer mode"
                      onReset={() => patchStudy(undefined)}
                    />
                  }
                >
                  <SegmentedControl
                    ariaLabel="Default Type-Answer Mode"
                    value={
                      draft.study?.typeAnswerMode === undefined
                        ? 'inherit'
                        : draft.study.typeAnswerMode
                          ? 'on'
                          : 'off'
                    }
                    onSelect={(val) =>
                      patchStudy(val === 'inherit' ? undefined : val === 'on')
                    }
                    options={[
                      {
                        value: 'inherit',
                        label:
                          inheritedStudy.sources.typeAnswerMode.kind ===
                          'ancestor'
                            ? `Inherit (${inheritedStudy.settings.typeAnswerMode ? 'On' : 'Off'})`
                            : 'Inherit (Global)',
                      },
                      { value: 'on', label: 'On' },
                      { value: 'off', label: 'Off' },
                    ]}
                  />
                </SettingRow>
              </SettingsGroup>

              <SettingsGroup
                title="Editor & Reading"
                description="Customize typography and outliner layout for notes in this scope."
              >
                <SettingRow
                  label="Editor Font"
                  htmlFor="rem-editor-font"
                  badge={
                    <OverrideBadge
                      source={resolvedEditor.sources.editorFont}
                      label="editor font"
                      onReset={() => patchEditor({ editorFont: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-editor-font"
                    aria-label="Editor Font"
                    value={draft.editor?.editorFont ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchEditor({
                        editorFont: val === '__inherit__' ? undefined : val,
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedEditor.sources.editorFont,
                        editorFontOptions.find(
                          (o) => o.id === inheritedEditor.settings.editorFont,
                        )?.label ?? inheritedEditor.settings.editorFont,
                      )}
                    </option>
                    <optgroup label="Local / System">
                      {editorFontOptions
                        .filter((o) => !o.online)
                        .map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Google Fonts (if enabled)">
                      {editorFontOptions
                        .filter((o) => o.online)
                        .map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                    </optgroup>
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="Editor Density"
                  htmlFor="rem-editor-density"
                  badge={
                    <OverrideBadge
                      source={resolvedEditor.sources.density}
                      label="editor density"
                      onReset={() => patchEditor({ density: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-editor-density"
                    aria-label="Editor Density"
                    value={draft.editor?.density ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchEditor({
                        density:
                          val === '__inherit__'
                            ? undefined
                            : (val as EditorDensity),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedEditor.sources.density,
                        DENSITY_LABELS[inheritedEditor.settings.density],
                      )}
                    </option>
                    <option value="compact">Compact</option>
                    <option value="comfortable">Comfortable</option>
                    <option value="large">Large</option>
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="Editor Max Width"
                  htmlFor="rem-editor-width"
                  badge={
                    <OverrideBadge
                      source={resolvedEditor.sources.editorMaxWidthPx}
                      label="editor max width"
                      onReset={() =>
                        patchEditor({ editorMaxWidthPx: undefined })
                      }
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-editor-width"
                    aria-label="Editor Max Width"
                    value={
                      draft.editor?.editorMaxWidthPx !== undefined
                        ? String(draft.editor.editorMaxWidthPx)
                        : '__inherit__'
                    }
                    onChange={(e) => {
                      const val = e.target.value
                      patchEditor({
                        editorMaxWidthPx:
                          val === '__inherit__' ? undefined : Number(val),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedEditor.sources.editorMaxWidthPx,
                        MAX_WIDTH_LABELS[
                          inheritedEditor.settings.editorMaxWidthPx
                        ] ?? `${inheritedEditor.settings.editorMaxWidthPx}px`,
                      )}
                    </option>
                    <option value="640">Narrow (640px)</option>
                    <option value="768">Standard (768px)</option>
                    <option value="960">Wide (960px)</option>
                    <option value="0">Full width</option>
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="Outliner Indentation"
                  htmlFor="rem-editor-indent"
                  badge={
                    <OverrideBadge
                      source={resolvedEditor.sources.indentWidth}
                      label="outliner indentation"
                      onReset={() => patchEditor({ indentWidth: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-editor-indent"
                    aria-label="Outliner Indentation"
                    value={draft.editor?.indentWidth ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchEditor({
                        indentWidth:
                          val === '__inherit__'
                            ? undefined
                            : (val as OutlinerIndent),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedEditor.sources.indentWidth,
                        OUTLINER_INDENT_VARS[
                          inheritedEditor.settings.indentWidth
                        ].label,
                      )}
                    </option>
                    {(['compact', 'standard', 'wide'] as OutlinerIndent[]).map(
                      (val) => (
                        <option key={val} value={val}>
                          {OUTLINER_INDENT_VARS[val].label}
                        </option>
                      ),
                    )}
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="Bullet Dots"
                  htmlFor="rem-editor-bullets"
                  badge={
                    <OverrideBadge
                      source={resolvedEditor.sources.bulletDots}
                      label="bullet dots"
                      onReset={() => patchEditor({ bulletDots: undefined })}
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-editor-bullets"
                    aria-label="Bullet Dots"
                    value={draft.editor?.bulletDots ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchEditor({
                        bulletDots:
                          val === '__inherit__'
                            ? undefined
                            : (val as BulletDotsMode),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedEditor.sources.bulletDots,
                        BULLET_DOTS_OPTIONS[inheritedEditor.settings.bulletDots]
                          .label,
                      )}
                    </option>
                    {(['off', 'nested', 'always'] as BulletDotsMode[]).map(
                      (val) => (
                        <option key={val} value={val}>
                          {BULLET_DOTS_OPTIONS[val].label}
                        </option>
                      ),
                    )}
                  </SettingsSelect>
                </SettingRow>

                <SettingRow
                  label="Bottom Insert Toolbar"
                  htmlFor="rem-editor-toolbar"
                  badge={
                    <OverrideBadge
                      source={resolvedEditor.sources.insertToolbarMode}
                      label="bottom insert toolbar"
                      onReset={() =>
                        patchEditor({ insertToolbarMode: undefined })
                      }
                    />
                  }
                >
                  <SettingsSelect
                    id="rem-editor-toolbar"
                    aria-label="Bottom Insert Toolbar"
                    value={draft.editor?.insertToolbarMode ?? '__inherit__'}
                    onChange={(e) => {
                      const val = e.target.value
                      patchEditor({
                        insertToolbarMode:
                          val === '__inherit__'
                            ? undefined
                            : (val as InsertToolbarMode),
                      })
                    }}
                  >
                    <option value="__inherit__">
                      {formatInheritOption(
                        inheritedEditor.sources.insertToolbarMode,
                        INSERT_TOOLBAR_OPTIONS[
                          inheritedEditor.settings.insertToolbarMode
                        ].label,
                      )}
                    </option>
                    {(['focused', 'always', 'off'] as InsertToolbarMode[]).map(
                      (val) => (
                        <option key={val} value={val}>
                          {INSERT_TOOLBAR_OPTIONS[val].label}
                        </option>
                      ),
                    )}
                  </SettingsSelect>
                </SettingRow>
              </SettingsGroup>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t px-4 sm:px-5 py-3 bg-card/30 flex flex-wrap items-center justify-between gap-2 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={counts.total === 0}
            onClick={() => setDraft({})}
            className="gap-1.5 text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" />
            <span>Reset all overrides</span>
          </Button>

          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleSave()}
              className="gap-1.5"
            >
              <SlidersHorizontal className="size-3.5" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function RemSettingsModal({
  open,
  rem,
  allRems,
  settings,
  aiConfig,
  onClose,
  onOpenGlobalSettings,
}: RemSettingsModalProps) {
  if (
    !open ||
    !rem ||
    rem.deletedAt !== null ||
    (rem.type !== 'folder' && rem.type !== 'document')
  ) {
    return null
  }

  return createPortal(
    <RemSettingsModalBody
      key={rem.id}
      rem={rem}
      allRems={allRems}
      settings={settings}
      aiConfig={aiConfig}
      onClose={onClose}
      onOpenGlobalSettings={onOpenGlobalSettings}
    />,
    document.body,
  )
}
