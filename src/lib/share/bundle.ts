import { db } from '@/db/database'
import {
  exportReferencedMediaAssets,
  importSerializedMediaAssets,
} from '@/db/mediaRepository'
import { syncRefsForRem } from '@/db/remRepository'
import { createInitialCardSchedule } from '@/lib/fsrsEngine'
import { isHighlightColor } from '@/lib/highlights'
import { normalizeOcclusionData } from '@/lib/imageOcclusion'
import { isSafeImageUrl } from '@/lib/media'
import { extractTags } from '@/lib/referenceParser'
import { isValidRemColor } from '@/lib/remAppearance'
import { normalizeRemCover } from '@/lib/remCover'
import {
  isQuotaExceededError,
  toUserFriendlyStorageError,
} from '@/lib/storageHealth'
import { collectTableTags, normalizeTableData } from '@/lib/tableData'
import type {
  ShareCard,
  ShareImportResult,
  SharePayload,
  ShareRem,
} from '@/lib/share/types'
import {
  collectSubtreeIds,
  computeKeyBetween,
  newId,
  nextHlc,
  sortRems,
} from '@/lib/tree'
import type {
  Card,
  CardDirection,
  CardOcclusionMeta,
  CardType,
  Rem,
  RemType,
  SerializedMediaAsset,
  StructuredCardItem,
} from '@/types/domain'

const VALID_REM_TYPES = new Set<RemType>([
  'folder',
  'document',
  'bullet',
  'portal',
])

const VALID_CARD_TYPES = new Set<string>([
  'basic',
  'multiline',
  'list',
  'ordered_list',
  'cloze',
  'image_occlusion',
  'table',
])

const VALID_DIRECTIONS = new Set<CardDirection>([
  'forward',
  'reverse',
  'bidirectional',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Resolves the nearest shareable root (folder or document) for the given active Rem.
 * If the user is zoomed into a bullet inside a document, walks up to its enclosing document.
 */
export function findShareableRootRem(
  allRems: Rem[],
  activeRem: Rem | null,
): Rem | null {
  if (!activeRem || activeRem.deletedAt !== null) return null
  if (activeRem.type === 'folder' || activeRem.type === 'document') {
    return activeRem
  }

  const byId = new Map(
    allRems.filter((r) => r.deletedAt === null).map((r) => [r.id, r]),
  )
  let current: Rem | undefined = activeRem
  const visited = new Set<string>()

  while (current && current.parentId && !visited.has(current.id)) {
    visited.add(current.id)
    const parent = byId.get(current.parentId)
    if (!parent) break
    if (parent.type === 'document' || parent.type === 'folder') {
      return parent
    }
    current = parent
  }

  return null
}

function toShareRem(rem: Rem, isRoot: boolean): ShareRem {
  return {
    id: rem.id,
    parentId: isRoot ? null : rem.parentId,
    orderKey: rem.orderKey,
    type: rem.type,
    content: rem.content,
    portalTargetId: rem.type === 'portal' ? rem.portalTargetId : null,
    collapsed: Boolean(rem.collapsed),
    tags: Array.isArray(rem.tags) ? [...rem.tags] : [],
    ...(rem.icon ? { icon: rem.icon } : {}),
    ...(rem.iconColor ? { iconColor: rem.iconColor } : {}),
    ...(rem.cover && (rem.type === 'document' || rem.type === 'folder')
      ? { cover: rem.cover }
      : {}),
    ...(rem.highlightColor ? { highlightColor: rem.highlightColor } : {}),
    ...(rem.deckDisabled ? { deckDisabled: true } : {}),
    ...(rem.occlusion ? { occlusion: rem.occlusion } : {}),
    ...(rem.table ? { table: rem.table } : {}),
  }
}

function toShareCard(card: Card, includedRemIds: Set<string>): ShareCard {
  const normalizedType: CardType =
    (card.cardType as string) === 'list' ? 'multiline' : card.cardType
  const filteredItems = Array.isArray(card.items)
    ? card.items.filter((item) => includedRemIds.has(item.remId))
    : undefined

  return {
    id: card.id,
    remId: card.remId,
    cardType: normalizedType,
    direction: card.direction,
    clozeIndex: card.clozeIndex ?? null,
    prompt: card.prompt,
    answer: card.answer,
    ...(card.stableKey ? { stableKey: card.stableKey } : {}),
    ...(filteredItems && filteredItems.length > 0
      ? { items: filteredItems }
      : {}),
    ...(card.occlusion ? { occlusion: card.occlusion } : {}),
    ...(card.tableMeta ? { tableMeta: card.tableMeta } : {}),
  }
}

/**
 * Packages an active folder or document subtree into a clean, FSRS-stripped SharePayload.
 * Portals pointing outside the shared subtree are dropped so private note titles are never leaked.
 */
export async function buildSharePayload(params: {
  rootRem: Rem
  allRems: Rem[]
  allCards: Card[]
  includeMedia?: boolean
}): Promise<SharePayload> {
  const { rootRem, allRems, allCards, includeMedia = true } = params
  if (rootRem.deletedAt !== null) {
    throw new Error('Cannot share a deleted item.')
  }
  if (rootRem.type !== 'document' && rootRem.type !== 'folder') {
    throw new Error('Only folders and documents can be shared.')
  }

  const subtreeIds = collectSubtreeIds(allRems, rootRem.id)
  const subtreeSet = new Set(subtreeIds)
  const byId = new Map(
    allRems.filter((r) => r.deletedAt === null).map((r) => [r.id, r]),
  )

  const includedRems: Rem[] = []
  for (const id of subtreeIds) {
    const rem = byId.get(id)
    if (!rem) continue
    // Drop portals that point outside the shared subtree so private note titles aren't leaked.
    if (
      rem.type === 'portal' &&
      (!rem.portalTargetId || !subtreeSet.has(rem.portalTargetId))
    ) {
      continue
    }
    includedRems.push(rem)
  }

  const includedRemIdSet = new Set(includedRems.map((r) => r.id))
  const includedCards = allCards.filter(
    (card) => card.deletedAt === null && includedRemIdSet.has(card.remId),
  )

  const shareRems = includedRems.map((rem) =>
    toShareRem(rem, rem.id === rootRem.id),
  )
  const shareCards = includedCards.map((card) =>
    toShareCard(card, includedRemIdSet),
  )

  const mediaAssets = includeMedia
    ? await exportReferencedMediaAssets(includedRems, includedCards)
    : []

  const fallbackTitle =
    rootRem.type === 'folder' ? 'Shared Folder' : 'Shared Document'

  return {
    app: 'openCard',
    kind: 'share',
    version: 1,
    createdAt: Date.now(),
    rootRemId: rootRem.id,
    rootType: rootRem.type,
    title: rootRem.content.trim() || fallbackTitle,
    rems: shareRems,
    cards: shareCards,
    ...(mediaAssets.length > 0 ? { mediaAssets } : {}),
  }
}

function sanitizeShareRem(raw: unknown): ShareRem {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error('Share payload contains an invalid note entry.')
  }

  const remType: RemType =
    typeof raw.type === 'string' && VALID_REM_TYPES.has(raw.type as RemType)
      ? (raw.type as RemType)
      : 'bullet'

  const icon =
    remType === 'document' && typeof raw.icon === 'string' && raw.icon.trim()
      ? raw.icon.trim()
      : null

  const iconColor =
    typeof raw.iconColor === 'string' && isValidRemColor(raw.iconColor)
      ? raw.iconColor
      : null

  const cover =
    remType === 'document' || remType === 'folder'
      ? normalizeRemCover(raw.cover)
      : null

  const highlightColor =
    typeof raw.highlightColor === 'string' &&
    isHighlightColor(raw.highlightColor)
      ? raw.highlightColor
      : null

  let occlusion = null
  if (
    isRecord(raw.occlusion) &&
    typeof raw.occlusion.imageSrc === 'string' &&
    isSafeImageUrl(raw.occlusion.imageSrc) &&
    Array.isArray(raw.occlusion.masks)
  ) {
    occlusion = normalizeOcclusionData({
      imageSrc: raw.occlusion.imageSrc,
      imageAlt:
        typeof raw.occlusion.imageAlt === 'string'
          ? raw.occlusion.imageAlt
          : undefined,
      mode:
        raw.occlusion.mode === 'hide_one_guess_one'
          ? 'hide_one_guess_one'
          : 'hide_all_guess_one',
      masks: raw.occlusion.masks as NonNullable<Rem['occlusion']>['masks'],
    })
  }

  const table = isRecord(raw.table)
    ? normalizeTableData(raw.table as Partial<NonNullable<Rem['table']>>)
    : null

  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((tag): tag is string => typeof tag === 'string')
    : []

  return {
    id: raw.id,
    parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
    orderKey: typeof raw.orderKey === 'string' && raw.orderKey ? raw.orderKey : 'a0',
    type: remType,
    content: typeof raw.content === 'string' ? raw.content : '',
    portalTargetId:
      remType === 'portal' && typeof raw.portalTargetId === 'string'
        ? raw.portalTargetId
        : null,
    collapsed: Boolean(raw.collapsed),
    tags,
    ...(icon ? { icon } : {}),
    ...(iconColor ? { iconColor } : {}),
    ...(cover ? { cover } : {}),
    ...(highlightColor ? { highlightColor } : {}),
    ...(raw.deckDisabled ? { deckDisabled: true } : {}),
    ...(occlusion ? { occlusion } : {}),
    ...(table ? { table } : {}),
  }
}

function sanitizeCardOcclusion(raw: unknown): CardOcclusionMeta | null {
  if (
    !isRecord(raw) ||
    typeof raw.imageSrc !== 'string' ||
    !isSafeImageUrl(raw.imageSrc) ||
    !Array.isArray(raw.masks)
  ) {
    return null
  }
  const normalized = normalizeOcclusionData({
    imageSrc: raw.imageSrc,
    mode:
      raw.mode === 'hide_one_guess_one'
        ? 'hide_one_guess_one'
        : 'hide_all_guess_one',
    masks: raw.masks as CardOcclusionMeta['masks'],
  })
  return {
    imageSrc: normalized.imageSrc,
    mode: normalized.mode,
    masks: normalized.masks,
    targetGroupIndex:
      typeof raw.targetGroupIndex === 'number' &&
      Number.isFinite(raw.targetGroupIndex)
        ? Math.max(1, Math.floor(raw.targetGroupIndex))
        : 1,
  }
}

function sanitizeShareCard(raw: unknown): ShareCard {
  if (
    !isRecord(raw) ||
    typeof raw.id !== 'string' ||
    !raw.id.trim() ||
    typeof raw.remId !== 'string' ||
    !raw.remId.trim()
  ) {
    throw new Error('Share payload contains an invalid flashcard entry.')
  }

  const rawType = typeof raw.cardType === 'string' ? raw.cardType : 'basic'
  const cardType: CardType =
    rawType === 'list'
      ? 'multiline'
      : VALID_CARD_TYPES.has(rawType as CardType)
        ? (rawType as CardType)
        : 'basic'

  const direction: CardDirection =
    typeof raw.direction === 'string' &&
    VALID_DIRECTIONS.has(raw.direction as CardDirection)
      ? (raw.direction as CardDirection)
      : 'forward'

  const items: StructuredCardItem[] | undefined = Array.isArray(raw.items)
    ? raw.items
        .filter(
          (item): item is StructuredCardItem =>
            isRecord(item) &&
            typeof item.remId === 'string' &&
            typeof item.text === 'string' &&
            typeof item.depth === 'number',
        )
        .map((item) => ({
          remId: item.remId,
          text: item.text,
          depth: item.depth,
        }))
    : undefined

  const occlusion = sanitizeCardOcclusion(raw.occlusion)

  return {
    id: raw.id,
    remId: raw.remId,
    cardType,
    direction,
    clozeIndex:
      typeof raw.clozeIndex === 'number' && Number.isFinite(raw.clozeIndex)
        ? raw.clozeIndex
        : null,
    prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
    answer: typeof raw.answer === 'string' ? raw.answer : '',
    ...(typeof raw.stableKey === 'string' && raw.stableKey
      ? { stableKey: raw.stableKey }
      : {}),
    ...(items && items.length > 0 ? { items } : {}),
    ...(occlusion ? { occlusion } : {}),
    ...(isRecord(raw.tableMeta)
      ? { tableMeta: raw.tableMeta as unknown as Card['tableMeta'] }
      : {}),
  }
}

function sanitizeMediaAssets(raw: unknown): SerializedMediaAsset[] {
  if (!Array.isArray(raw)) return []
  const out: SerializedMediaAsset[] = []
  for (const item of raw) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.dataBase64 !== 'string' ||
      !item.dataBase64
    ) {
      continue
    }
    const mimeType =
      typeof item.mimeType === 'string' && item.mimeType.startsWith('image/')
        ? item.mimeType
        : 'image/png'
    out.push({
      id: item.id.trim(),
      mimeType,
      dataBase64: item.dataBase64,
      size:
        typeof item.size === 'number' && Number.isFinite(item.size)
          ? item.size
          : 0,
      width:
        typeof item.width === 'number' && Number.isFinite(item.width)
          ? item.width
          : null,
      height:
        typeof item.height === 'number' && Number.isFinite(item.height)
          ? item.height
          : null,
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    })
  }
  return out
}

export function validateSharePayload(raw: unknown): SharePayload {
  if (!isRecord(raw)) {
    throw new Error('Invalid share payload.')
  }
  if (raw.app !== 'openCard' || raw.kind !== 'share' || raw.version !== 1) {
    throw new Error('Unsupported or unrecognized openCard share format.')
  }
  if (raw.rootType !== 'document' && raw.rootType !== 'folder') {
    throw new Error('Share payload has an invalid root type.')
  }
  if (typeof raw.rootRemId !== 'string' || !raw.rootRemId.trim()) {
    throw new Error('Share payload is missing a root identifier.')
  }
  if (!Array.isArray(raw.rems) || raw.rems.length === 0) {
    throw new Error('Share payload contains no notes or folders.')
  }

  const rems = raw.rems.map(sanitizeShareRem)
  const rootRem = rems.find((r) => r.id === raw.rootRemId)
  if (!rootRem) {
    throw new Error('Share payload is missing its root folder or document.')
  }

  const cards = Array.isArray(raw.cards) ? raw.cards.map(sanitizeShareCard) : []
  const mediaAssets = sanitizeMediaAssets(raw.mediaAssets)
  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim()
      : rootRem.content.trim() ||
        (raw.rootType === 'folder' ? 'Shared Folder' : 'Shared Document')

  return {
    app: 'openCard',
    kind: 'share',
    version: 1,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : Date.now(),
    rootRemId: raw.rootRemId,
    rootType: raw.rootType,
    title,
    rems,
    cards,
    ...(mediaAssets.length > 0 ? { mediaAssets } : {}),
  }
}

/**
 * Imports a validated SharePayload into the local Dexie workspace as a fresh,
 * independent copy with newly generated IDs and reset FSRS scheduling state.
 */
export async function importSharePayload(
  payload: SharePayload,
  options?: { targetParentId?: string | null },
): Promise<ShareImportResult> {
  const targetParentId = options?.targetParentId ?? null
  const now = Date.now()
  const hlc = nextHlc()
  const initialSchedule = createInitialCardSchedule(now)

  const remIdMap = new Map<string, string>()
  for (const rem of payload.rems) {
    remIdMap.set(rem.id, newId())
  }
  const newRootId = remIdMap.get(payload.rootRemId)
  if (!newRootId) {
    throw new Error('Share payload root could not be mapped.')
  }

  try {
    const existingSiblings = await db.rems
      .filter((r) => r.deletedAt === null && r.parentId === targetParentId)
      .toArray()
    const sortedSiblings = sortRems(existingSiblings)
    const lastSiblingKey =
      sortedSiblings.length > 0
        ? sortedSiblings[sortedSiblings.length - 1].orderKey
        : null
    const rootOrderKey = computeKeyBetween(lastSiblingKey, null)

    const remsToInsert: Rem[] = payload.rems.map((src) => {
      const isRoot = src.id === payload.rootRemId
      const mappedId = remIdMap.get(src.id)!
      const mappedParentId = isRoot
        ? targetParentId
        : src.parentId
          ? (remIdMap.get(src.parentId) ?? newRootId)
          : newRootId
      const mappedPortalTargetId =
        src.type === 'portal' && src.portalTargetId
          ? (remIdMap.get(src.portalTargetId) ?? null)
          : null

      const mergedTags = [
        ...new Set([
          ...(src.tags ?? []),
          ...extractTags(src.content ?? ''),
          ...collectTableTags(src.table),
        ]),
      ]

      return {
        id: mappedId,
        parentId: mappedParentId,
        orderKey: isRoot ? rootOrderKey : src.orderKey,
        type: src.type,
        content: src.content,
        portalTargetId: mappedPortalTargetId,
        isPinned: false,
        collapsed: Boolean(src.collapsed),
        tags: mergedTags,
        ...(src.icon !== undefined ? { icon: src.icon } : {}),
        ...(src.iconColor !== undefined ? { iconColor: src.iconColor } : {}),
        ...(src.cover !== undefined ? { cover: src.cover } : {}),
        ...(src.highlightColor !== undefined
          ? { highlightColor: src.highlightColor }
          : {}),
        ...(src.deckDisabled ? { deckDisabled: true } : {}),
        ...(src.occlusion !== undefined ? { occlusion: src.occlusion } : {}),
        ...(src.table !== undefined ? { table: src.table } : {}),
        createdAt: now,
        updatedHlc: hlc,
        deletedAt: null,
      }
    })

    const cardsToInsert: Card[] = []
    for (const srcCard of payload.cards) {
      const mappedRemId = remIdMap.get(srcCard.remId)
      if (!mappedRemId) continue

      const remappedItems = srcCard.items?.map((item) => ({
        ...item,
        remId: remIdMap.get(item.remId) ?? mappedRemId,
      }))

      cardsToInsert.push({
        id: newId(),
        remId: mappedRemId,
        cardType:
          (srcCard.cardType as string) === 'list'
            ? 'multiline'
            : srcCard.cardType,
        direction: srcCard.direction,
        clozeIndex: srcCard.clozeIndex,
        prompt: srcCard.prompt,
        answer: srcCard.answer,
        ...(srcCard.stableKey !== undefined
          ? { stableKey: srcCard.stableKey }
          : {}),
        ...(remappedItems ? { items: remappedItems } : {}),
        ...(srcCard.occlusion !== undefined
          ? { occlusion: srcCard.occlusion }
          : {}),
        ...(srcCard.tableMeta !== undefined
          ? { tableMeta: srcCard.tableMeta }
          : {}),
        ...initialSchedule,
        suspended: false,
        updatedHlc: hlc,
        deletedAt: null,
      })
    }

    await db.transaction('rw', [db.rems, db.cards], async () => {
      if (remsToInsert.length > 0) {
        await db.rems.bulkPut(remsToInsert)
      }
      if (cardsToInsert.length > 0) {
        await db.cards.bulkPut(cardsToInsert)
      }
    })

    const mediaCount = await importSerializedMediaAssets(
      payload.mediaAssets ?? [],
    )

    for (const rem of remsToInsert) {
      if (rem.type === 'bullet') {
        await syncRefsForRem(rem.id)
      }
    }

    return {
      rootRemId: newRootId,
      title: payload.title,
      remCount: remsToInsert.length,
      cardCount: cardsToInsert.length,
      mediaCount,
    }
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw toUserFriendlyStorageError(err, 'import')
    }
    throw err
  }
}
