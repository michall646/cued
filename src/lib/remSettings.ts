import type { AiCardGenStyle } from '@/lib/ai/prompts'
import type { AiProviderConfig } from '@/lib/ai/types'
import type {
  AppSettings,
  SchedulerSettings,
  SupportedLocale,
} from '@/lib/settingsStore'
import type {
  Rem,
  RemAiCardGenStyle,
  RemAiResponseLanguage,
  RemAiSettingsOverride,
  RemAiTutorStyle,
  RemBulletDotsMode,
  RemEditorDensity,
  RemEditorSettingsOverride,
  RemInsertToolbarMode,
  RemLeechAction,
  RemNewReviewMix,
  RemOutlinerIndent,
  RemReviewOrder,
  RemSchedulerSettingsOverride,
  RemSettings,
  RemStudySettingsOverride,
} from '@/types/domain'

const VALID_REVIEW_ORDERS = new Set<RemReviewOrder>([
  'random',
  'document_order',
  'due_oldest',
  'shortest_interval',
])

const VALID_NEW_REVIEW_MIXES = new Set<RemNewReviewMix>([
  'reviews_first',
  'new_first',
  'interleave',
])

const VALID_LEECH_ACTIONS = new Set<RemLeechAction>(['suspend', 'warn'])

const VALID_RESPONSE_LANGUAGES = new Set<RemAiResponseLanguage>([
  'auto',
  'en',
  'pl',
  'de',
  'es',
  'fr',
])

const VALID_TUTOR_STYLES = new Set<RemAiTutorStyle>([
  'socratic',
  'concise',
  'detailed',
])

const VALID_CARD_GEN_STYLES = new Set<RemAiCardGenStyle>([
  'mixed',
  'basic',
  'cloze',
  'multiline',
])

const VALID_DENSITIES = new Set<RemEditorDensity>([
  'compact',
  'comfortable',
  'large',
])

const VALID_INDENT_WIDTHS = new Set<RemOutlinerIndent>([
  'compact',
  'standard',
  'wide',
])

const VALID_BULLET_DOTS = new Set<RemBulletDotsMode>([
  'off',
  'nested',
  'always',
])

const VALID_INSERT_TOOLBAR_MODES = new Set<RemInsertToolbarMode>([
  'focused',
  'always',
  'off',
])

const LOCALE_SHORT_LABELS: Record<SupportedLocale, string> = {
  en: 'English',
  pl: 'Polski',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
}

export type SettingSource =
  | { kind: 'global' }
  | {
      kind: 'self'
      remId: string
      remTitle: string
      remType: 'folder' | 'document'
    }
  | {
      kind: 'ancestor'
      remId: string
      remTitle: string
      remType: 'folder' | 'document'
    }

export function isSettingsContainerRem(
  rem: Rem | null | undefined,
): rem is Rem & { type: 'folder' | 'document' } {
  return (
    rem != null &&
    rem.deletedAt === null &&
    (rem.type === 'folder' || rem.type === 'document')
  )
}

function clampInt(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.max(min, Math.min(max, Math.round(value)))
}

function normalizeSchedulerOverride(
  raw: unknown,
): RemSchedulerSettingsOverride | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const obj = raw as Record<string, unknown>
  const out: RemSchedulerSettingsOverride = {}

  if (
    typeof obj.requestRetention === 'number' &&
    Number.isFinite(obj.requestRetention)
  ) {
    out.requestRetention = Number(
      Math.max(0.75, Math.min(0.97, obj.requestRetention)).toFixed(2),
    )
  }

  const maxInterval = clampInt(obj.maximumInterval, 1, 36500)
  if (maxInterval !== undefined) out.maximumInterval = maxInterval

  if (typeof obj.enableFuzz === 'boolean') out.enableFuzz = obj.enableFuzz
  if (typeof obj.enableShortTerm === 'boolean') {
    out.enableShortTerm = obj.enableShortTerm
  }

  if (typeof obj.learningSteps === 'string') {
    const trimmed = obj.learningSteps.trim().slice(0, 100)
    if (trimmed) out.learningSteps = trimmed
  }

  if (typeof obj.relearningSteps === 'string') {
    const trimmed = obj.relearningSteps.trim().slice(0, 100)
    if (trimmed) out.relearningSteps = trimmed
  }

  if (typeof obj.burySiblings === 'boolean') {
    out.burySiblings = obj.burySiblings
  }

  const dailyNewLimit = clampInt(obj.dailyNewLimit, 0, 9999)
  if (dailyNewLimit !== undefined) out.dailyNewLimit = dailyNewLimit

  const dailyReviewLimit = clampInt(obj.dailyReviewLimit, 0, 9999)
  if (dailyReviewLimit !== undefined) out.dailyReviewLimit = dailyReviewLimit

  if (
    typeof obj.reviewOrder === 'string' &&
    VALID_REVIEW_ORDERS.has(obj.reviewOrder as RemReviewOrder)
  ) {
    out.reviewOrder = obj.reviewOrder as RemReviewOrder
  }

  if (
    typeof obj.newReviewMix === 'string' &&
    VALID_NEW_REVIEW_MIXES.has(obj.newReviewMix as RemNewReviewMix)
  ) {
    out.newReviewMix = obj.newReviewMix as RemNewReviewMix
  }

  const leechThreshold = clampInt(obj.leechThreshold, 0, 100)
  if (leechThreshold !== undefined) out.leechThreshold = leechThreshold

  if (
    typeof obj.leechAction === 'string' &&
    VALID_LEECH_ACTIONS.has(obj.leechAction as RemLeechAction)
  ) {
    out.leechAction = obj.leechAction as RemLeechAction
  }

  if (typeof obj.customWeights === 'string') {
    const trimmed = obj.customWeights.trim().slice(0, 1000)
    if (trimmed) out.customWeights = trimmed
  }

  return Object.keys(out).length > 0 ? out : undefined
}

function normalizeAiOverride(raw: unknown): RemAiSettingsOverride | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const obj = raw as Record<string, unknown>
  const out: RemAiSettingsOverride = {}

  if (
    typeof obj.responseLanguage === 'string' &&
    VALID_RESPONSE_LANGUAGES.has(obj.responseLanguage as RemAiResponseLanguage)
  ) {
    out.responseLanguage = obj.responseLanguage as RemAiResponseLanguage
  }

  if (
    typeof obj.tutorStyle === 'string' &&
    VALID_TUTOR_STYLES.has(obj.tutorStyle as RemAiTutorStyle)
  ) {
    out.tutorStyle = obj.tutorStyle as RemAiTutorStyle
  }

  if (typeof obj.customInstructions === 'string') {
    const trimmed = obj.customInstructions.trim().slice(0, 1000)
    if (trimmed) out.customInstructions = trimmed
  }

  if (
    typeof obj.defaultCardGenStyle === 'string' &&
    VALID_CARD_GEN_STYLES.has(obj.defaultCardGenStyle as RemAiCardGenStyle)
  ) {
    out.defaultCardGenStyle = obj.defaultCardGenStyle as RemAiCardGenStyle
  }

  return Object.keys(out).length > 0 ? out : undefined
}

function normalizeStudyOverride(
  raw: unknown,
): RemStudySettingsOverride | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const obj = raw as Record<string, unknown>
  const out: RemStudySettingsOverride = {}

  if (typeof obj.typeAnswerMode === 'boolean') {
    out.typeAnswerMode = obj.typeAnswerMode
  }

  return Object.keys(out).length > 0 ? out : undefined
}

function normalizeEditorOverride(
  raw: unknown,
): RemEditorSettingsOverride | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const obj = raw as Record<string, unknown>
  const out: RemEditorSettingsOverride = {}

  if (typeof obj.editorFont === 'string') {
    const trimmed = obj.editorFont.trim().slice(0, 120)
    if (trimmed) out.editorFont = trimmed
  }

  if (
    typeof obj.density === 'string' &&
    VALID_DENSITIES.has(obj.density as RemEditorDensity)
  ) {
    out.density = obj.density as RemEditorDensity
  }

  if (
    typeof obj.editorMaxWidthPx === 'number' &&
    Number.isFinite(obj.editorMaxWidthPx)
  ) {
    out.editorMaxWidthPx =
      obj.editorMaxWidthPx === 0
        ? 0
        : Math.max(520, Math.min(1400, Math.round(obj.editorMaxWidthPx)))
  }

  if (
    typeof obj.indentWidth === 'string' &&
    VALID_INDENT_WIDTHS.has(obj.indentWidth as RemOutlinerIndent)
  ) {
    out.indentWidth = obj.indentWidth as RemOutlinerIndent
  }

  if (
    typeof obj.bulletDots === 'string' &&
    VALID_BULLET_DOTS.has(obj.bulletDots as RemBulletDotsMode)
  ) {
    out.bulletDots = obj.bulletDots as RemBulletDotsMode
  }

  if (
    typeof obj.insertToolbarMode === 'string' &&
    VALID_INSERT_TOOLBAR_MODES.has(
      obj.insertToolbarMode as RemInsertToolbarMode,
    )
  ) {
    out.insertToolbarMode = obj.insertToolbarMode as RemInsertToolbarMode
  }

  return Object.keys(out).length > 0 ? out : undefined
}

export function normalizeRemSettings(raw: unknown): RemSettings | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>

  const scheduler = normalizeSchedulerOverride(obj.scheduler)
  const ai = normalizeAiOverride(obj.ai)
  const study = normalizeStudyOverride(obj.study)
  const editor = normalizeEditorOverride(obj.editor)

  const out: RemSettings = {}
  if (scheduler) out.scheduler = scheduler
  if (ai) out.ai = ai
  if (study) out.study = study
  if (editor) out.editor = editor

  return Object.keys(out).length > 0 ? out : null
}

function countDefinedKeys(obj: object | undefined): number {
  if (!obj) return 0
  let count = 0
  for (const val of Object.values(obj)) {
    if (val !== undefined) count += 1
  }
  return count
}

export function countRemSettingsOverrides(
  settings: RemSettings | null | undefined,
): {
  total: number
  scheduler: number
  ai: number
  study: number
  editor: number
} {
  const normalized = normalizeRemSettings(settings)
  if (!normalized) {
    return { total: 0, scheduler: 0, ai: 0, study: 0, editor: 0 }
  }
  const scheduler = countDefinedKeys(normalized.scheduler)
  const ai = countDefinedKeys(normalized.ai)
  const study = countDefinedKeys(normalized.study)
  const editor = countDefinedKeys(normalized.editor)
  return {
    total: scheduler + ai + study + editor,
    scheduler,
    ai,
    study,
    editor,
  }
}

export function hasRemSettingsOverrides(rem: Rem | null | undefined): boolean {
  if (!isSettingsContainerRem(rem)) return false
  return countRemSettingsOverrides(rem.settings).total > 0
}

export function buildRemByIdMap(allRems: Rem[]): Map<string, Rem> {
  const map = new Map<string, Rem>()
  for (const rem of allRems) {
    if (rem.deletedAt === null) {
      map.set(rem.id, rem)
    }
  }
  return map
}

/**
 * Collects active container rems (`folder` / `document`) from root down to `remId`
 * (or the owning document/folder when `remId` points to a bullet/portal).
 */
export function collectSettingsChain(
  allRems: Rem[],
  remId: string | null | undefined,
  remByIdArg?: Map<string, Rem>,
): Array<Rem & { type: 'folder' | 'document' }> {
  if (!remId) return []
  const byId = remByIdArg ?? buildRemByIdMap(allRems)
  const trail: Array<Rem & { type: 'folder' | 'document' }> = []
  const seen = new Set<string>()
  let current = byId.get(remId)

  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    if (isSettingsContainerRem(current)) {
      trail.unshift(current)
    }
    current = current.parentId ? byId.get(current.parentId) : undefined
  }

  return trail
}

function makeSource(
  container: Rem & { type: 'folder' | 'document' },
  targetRemId: string | null | undefined,
): SettingSource {
  const remTitle =
    container.content.trim() ||
    (container.type === 'folder' ? 'Untitled Folder' : 'Untitled Document')
  return {
    kind: container.id === targetRemId ? 'self' : 'ancestor',
    remId: container.id,
    remTitle,
    remType: container.type,
  }
}

function applyLayeredOverrides<T extends object>(
  keys: ReadonlyArray<keyof T>,
  base: T,
  chain: Array<Rem & { type: 'folder' | 'document' }>,
  getSection: (
    rem: Rem & { type: 'folder' | 'document' },
  ) => Partial<T> | undefined,
  targetRemId: string | null | undefined,
): {
  resolved: T
  sources: Record<keyof T, SettingSource>
  selfOverrideCount: number
  inheritedOverrideCount: number
} {
  const resolved = { ...base }
  const sources = {} as Record<keyof T, SettingSource>
  for (const key of keys) {
    sources[key] = { kind: 'global' }
  }

  for (const container of chain) {
    const section = getSection(container)
    if (!section) continue
    const source = makeSource(container, targetRemId)
    for (const key of keys) {
      const value = section[key]
      if (value !== undefined) {
        resolved[key] = value as T[keyof T]
        sources[key] = source
      }
    }
  }

  let selfOverrideCount = 0
  let inheritedOverrideCount = 0
  for (const key of keys) {
    const src = sources[key]
    if (src.kind === 'self') selfOverrideCount += 1
    else if (src.kind === 'ancestor') inheritedOverrideCount += 1
  }

  return { resolved, sources, selfOverrideCount, inheritedOverrideCount }
}

const SCHEDULER_OVERRIDE_KEYS: ReadonlyArray<
  keyof RemSchedulerSettingsOverride
> = [
  'requestRetention',
  'maximumInterval',
  'enableFuzz',
  'enableShortTerm',
  'learningSteps',
  'relearningSteps',
  'burySiblings',
  'dailyNewLimit',
  'dailyReviewLimit',
  'reviewOrder',
  'newReviewMix',
  'leechThreshold',
  'leechAction',
  'customWeights',
]

export interface ResolvedSchedulerSettingsResult {
  settings: SchedulerSettings
  sources: Record<keyof RemSchedulerSettingsOverride, SettingSource>
  hasOverrides: boolean
  selfOverrideCount: number
  inheritedOverrideCount: number
}

export function resolveSchedulerSettingsForRem(
  allRems: Rem[],
  remId: string | null | undefined,
  globalScheduler: SchedulerSettings,
  remById?: Map<string, Rem>,
): ResolvedSchedulerSettingsResult {
  const chain = collectSettingsChain(allRems, remId, remById)
  const baseOverride: Record<keyof RemSchedulerSettingsOverride, unknown> = {
    requestRetention: globalScheduler.requestRetention,
    maximumInterval: globalScheduler.maximumInterval,
    enableFuzz: globalScheduler.enableFuzz,
    enableShortTerm: globalScheduler.enableShortTerm,
    learningSteps: globalScheduler.learningSteps,
    relearningSteps: globalScheduler.relearningSteps,
    burySiblings: globalScheduler.burySiblings,
    dailyNewLimit: globalScheduler.dailyNewLimit,
    dailyReviewLimit: globalScheduler.dailyReviewLimit,
    reviewOrder: globalScheduler.reviewOrder,
    newReviewMix: globalScheduler.newReviewMix,
    leechThreshold: globalScheduler.leechThreshold,
    leechAction: globalScheduler.leechAction,
    customWeights: globalScheduler.customWeights,
  }

  const { resolved, sources, selfOverrideCount, inheritedOverrideCount } =
    applyLayeredOverrides(
      SCHEDULER_OVERRIDE_KEYS,
      baseOverride as Required<RemSchedulerSettingsOverride>,
      chain,
      (r) => normalizeRemSettings(r.settings)?.scheduler,
      remId,
    )

  return {
    settings: {
      ...globalScheduler,
      ...resolved,
    },
    sources,
    hasOverrides: selfOverrideCount > 0 || inheritedOverrideCount > 0,
    selfOverrideCount,
    inheritedOverrideCount,
  }
}

interface AiLayeredShape {
  responseLanguage: RemAiResponseLanguage
  tutorStyle: RemAiTutorStyle
  customInstructions: string
  defaultCardGenStyle: AiCardGenStyle
}

const AI_OVERRIDE_KEYS: ReadonlyArray<keyof RemAiSettingsOverride> = [
  'responseLanguage',
  'tutorStyle',
  'customInstructions',
  'defaultCardGenStyle',
]

export interface ResolvedAiSettingsResult {
  config: AiProviderConfig
  customInstructions: string | null
  defaultCardGenStyle: AiCardGenStyle
  sources: Record<keyof RemAiSettingsOverride, SettingSource>
  hasOverrides: boolean
  selfOverrideCount: number
  inheritedOverrideCount: number
}

export function resolveAiSettingsForRem(
  allRems: Rem[],
  remId: string | null | undefined,
  globalAiConfig: AiProviderConfig,
  remById?: Map<string, Rem>,
): ResolvedAiSettingsResult {
  const chain = collectSettingsChain(allRems, remId, remById)
  const base: AiLayeredShape = {
    responseLanguage: globalAiConfig.responseLanguage,
    tutorStyle: globalAiConfig.tutorStyle,
    customInstructions: '',
    defaultCardGenStyle: 'mixed',
  }

  const { resolved, sources, selfOverrideCount, inheritedOverrideCount } =
    applyLayeredOverrides(
      AI_OVERRIDE_KEYS,
      base,
      chain,
      (r) => normalizeRemSettings(r.settings)?.ai,
      remId,
    )

  const trimmedInstructions = resolved.customInstructions.trim()
  return {
    config: {
      ...globalAiConfig,
      responseLanguage: resolved.responseLanguage,
      tutorStyle: resolved.tutorStyle,
    },
    customInstructions: trimmedInstructions ? trimmedInstructions : null,
    defaultCardGenStyle: resolved.defaultCardGenStyle,
    sources,
    hasOverrides: selfOverrideCount > 0 || inheritedOverrideCount > 0,
    selfOverrideCount,
    inheritedOverrideCount,
  }
}

export function resolveAiSettingsForScope(
  allRems: Rem[],
  scopeRemIds: string[],
  globalAiConfig: AiProviderConfig,
  remByIdArg?: Map<string, Rem>,
): ResolvedAiSettingsResult {
  const byId = remByIdArg ?? buildRemByIdMap(allRems)
  if (scopeRemIds.length === 0) {
    return resolveAiSettingsForRem(allRems, null, globalAiConfig, byId)
  }
  if (scopeRemIds.length === 1) {
    return resolveAiSettingsForRem(allRems, scopeRemIds[0], globalAiConfig, byId)
  }

  const chains = scopeRemIds
    .map((id) => collectSettingsChain(allRems, id, byId))
    .filter((c) => c.length > 0)

  if (chains.length === 0) {
    return resolveAiSettingsForRem(allRems, null, globalAiConfig, byId)
  }

  let lcaId: string | null = null
  const minLen = Math.min(...chains.map((c) => c.length))
  for (let i = 0; i < minLen; i++) {
    const candidateId = chains[0][i].id
    if (chains.every((c) => c[i].id === candidateId)) {
      lcaId = candidateId
    } else {
      break
    }
  }

  return resolveAiSettingsForRem(allRems, lcaId, globalAiConfig, byId)
}

const STUDY_OVERRIDE_KEYS: ReadonlyArray<keyof RemStudySettingsOverride> = [
  'typeAnswerMode',
]

export interface ResolvedStudySettingsResult {
  settings: {
    typeAnswerMode: boolean
  }
  sources: Record<keyof RemStudySettingsOverride, SettingSource>
  hasOverrides: boolean
  selfOverrideCount: number
  inheritedOverrideCount: number
}

export function resolveStudySettingsForRem(
  allRems: Rem[],
  remId: string | null | undefined,
  globalTypeAnswerMode: boolean,
  remById?: Map<string, Rem>,
): ResolvedStudySettingsResult {
  const chain = collectSettingsChain(allRems, remId, remById)
  const base: Required<RemStudySettingsOverride> = {
    typeAnswerMode: globalTypeAnswerMode,
  }

  const { resolved, sources, selfOverrideCount, inheritedOverrideCount } =
    applyLayeredOverrides(
      STUDY_OVERRIDE_KEYS,
      base,
      chain,
      (r) => normalizeRemSettings(r.settings)?.study,
      remId,
    )

  return {
    settings: resolved,
    sources,
    hasOverrides: selfOverrideCount > 0 || inheritedOverrideCount > 0,
    selfOverrideCount,
    inheritedOverrideCount,
  }
}

const EDITOR_OVERRIDE_KEYS: ReadonlyArray<keyof RemEditorSettingsOverride> = [
  'editorFont',
  'density',
  'editorMaxWidthPx',
  'indentWidth',
  'bulletDots',
  'insertToolbarMode',
]

export interface ResolvedEditorSettingsResult {
  settings: Required<RemEditorSettingsOverride>
  sources: Record<keyof RemEditorSettingsOverride, SettingSource>
  hasOverrides: boolean
  selfOverrideCount: number
  inheritedOverrideCount: number
}

export function resolveEditorSettingsForRem(
  allRems: Rem[],
  remId: string | null | undefined,
  globalAppearance: AppSettings['appearance'],
  remById?: Map<string, Rem>,
): ResolvedEditorSettingsResult {
  const chain = collectSettingsChain(allRems, remId, remById)
  const base: Required<RemEditorSettingsOverride> = {
    editorFont: globalAppearance.editorFont,
    density: globalAppearance.density,
    editorMaxWidthPx: globalAppearance.editorMaxWidthPx,
    indentWidth: globalAppearance.indentWidth,
    bulletDots: globalAppearance.bulletDots,
    insertToolbarMode: globalAppearance.insertToolbarMode,
  }

  const { resolved, sources, selfOverrideCount, inheritedOverrideCount } =
    applyLayeredOverrides(
      EDITOR_OVERRIDE_KEYS,
      base,
      chain,
      (r) => normalizeRemSettings(r.settings)?.editor,
      remId,
    )

  return {
    settings: resolved,
    sources,
    hasOverrides: selfOverrideCount > 0 || inheritedOverrideCount > 0,
    selfOverrideCount,
    inheritedOverrideCount,
  }
}

export function summarizeRemSettingsOverrides(
  rem: Rem,
  allRems: Rem[],
  globalSettings: AppSettings,
  globalAiConfig: AiProviderConfig,
): string[] {
  if (!isSettingsContainerRem(rem)) return []
  const byId = buildRemByIdMap(allRems)
  const aiRes = resolveAiSettingsForRem(allRems, rem.id, globalAiConfig, byId)
  const schedRes = resolveSchedulerSettingsForRem(
    allRems,
    rem.id,
    globalSettings.scheduler,
    byId,
  )
  const studyRes = resolveStudySettingsForRem(allRems, rem.id, false, byId)
  const editorRes = resolveEditorSettingsForRem(
    allRems,
    rem.id,
    globalSettings.appearance,
    byId,
  )

  const items: string[] = []

  if (aiRes.sources.responseLanguage.kind !== 'global') {
    const lang = aiRes.config.responseLanguage
    const label =
      lang === 'auto'
        ? `Match app (${LOCALE_SHORT_LABELS[globalSettings.language] ?? globalSettings.language})`
        : (LOCALE_SHORT_LABELS[lang] ?? lang.toUpperCase())
    items.push(`AI: ${label}`)
  }
  if (aiRes.sources.tutorStyle.kind !== 'global') {
    const style = aiRes.config.tutorStyle
    items.push(`Tutor: ${style[0].toUpperCase()}${style.slice(1)}`)
  }
  if (aiRes.sources.customInstructions.kind !== 'global') {
    items.push('AI instructions')
  }
  if (aiRes.sources.defaultCardGenStyle.kind !== 'global') {
    items.push(`Card gen: ${aiRes.defaultCardGenStyle}`)
  }

  if (schedRes.sources.requestRetention.kind !== 'global') {
    items.push(
      `Retention: ${Math.round(schedRes.settings.requestRetention * 100)}%`,
    )
  }
  if (schedRes.sources.dailyNewLimit.kind !== 'global') {
    items.push(
      schedRes.settings.dailyNewLimit === 0
        ? 'New/day: Unlimited'
        : `New/day: ${schedRes.settings.dailyNewLimit}`,
    )
  }
  if (schedRes.sources.dailyReviewLimit.kind !== 'global') {
    items.push(
      schedRes.settings.dailyReviewLimit === 0
        ? 'Reviews/day: Unlimited'
        : `Reviews/day: ${schedRes.settings.dailyReviewLimit}`,
    )
  }
  if (schedRes.sources.reviewOrder.kind !== 'global') {
    const orderLabels: Record<RemReviewOrder, string> = {
      random: 'Random',
      document_order: 'In order',
      due_oldest: 'Oldest due',
      shortest_interval: 'Shortest interval',
    }
    items.push(`Order: ${orderLabels[schedRes.settings.reviewOrder]}`)
  }
  if (schedRes.sources.burySiblings.kind !== 'global') {
    items.push(
      schedRes.settings.burySiblings ? 'Bury siblings' : 'Show siblings',
    )
  }
  if (
    schedRes.sources.learningSteps.kind !== 'global' ||
    schedRes.sources.relearningSteps.kind !== 'global' ||
    schedRes.sources.enableShortTerm.kind !== 'global' ||
    schedRes.sources.maximumInterval.kind !== 'global' ||
    schedRes.sources.enableFuzz.kind !== 'global' ||
    schedRes.sources.newReviewMix.kind !== 'global' ||
    schedRes.sources.leechThreshold.kind !== 'global' ||
    schedRes.sources.leechAction.kind !== 'global' ||
    schedRes.sources.customWeights.kind !== 'global'
  ) {
    items.push('Custom FSRS')
  }

  if (studyRes.sources.typeAnswerMode.kind !== 'global') {
    items.push(
      studyRes.settings.typeAnswerMode ? 'Type-answer: On' : 'Type-answer: Off',
    )
  }

  if (
    editorRes.sources.editorFont.kind !== 'global' ||
    editorRes.sources.density.kind !== 'global' ||
    editorRes.sources.editorMaxWidthPx.kind !== 'global' ||
    editorRes.sources.indentWidth.kind !== 'global' ||
    editorRes.sources.bulletDots.kind !== 'global' ||
    editorRes.sources.insertToolbarMode.kind !== 'global'
  ) {
    items.push('Custom editor')
  }

  if (items.length <= 3) return items
  return [...items.slice(0, 3), `+${items.length - 3} more`]
}
