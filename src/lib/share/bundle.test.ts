import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Card, Rem, SerializedMediaAsset } from '@/types/domain'

const {
  remsPut,
  cardsPut,
  existingRems,
  exportMediaMock,
  importMediaMock,
  syncRefsMock,
} = vi.hoisted(() => ({
  remsPut: vi.fn(async (_rems: Rem[]) => undefined),
  cardsPut: vi.fn(async (_cards: Card[]) => undefined),
  existingRems: [] as Rem[],
  exportMediaMock: vi.fn(
    async (..._args: unknown[]): Promise<SerializedMediaAsset[]> => [],
  ),
  importMediaMock: vi.fn(async (assets: SerializedMediaAsset[]) => assets.length),
  syncRefsMock: vi.fn(async (_id: string) => undefined),
}))

vi.mock('@/db/database', () => ({
  db: {
    transaction: async (_mode: string, _tables: unknown, fn: () => Promise<void>) =>
      fn(),
    rems: {
      filter: (pred: (r: Rem) => boolean) => ({
        toArray: async () => existingRems.filter(pred),
      }),
      bulkPut: remsPut,
    },
    cards: {
      bulkPut: cardsPut,
    },
  },
}))

vi.mock('@/db/mediaRepository', () => ({
  exportReferencedMediaAssets: (...args: unknown[]) => exportMediaMock(...args),
  importSerializedMediaAssets: (assets: SerializedMediaAsset[]) =>
    importMediaMock(assets),
}))

vi.mock('@/db/remRepository', () => ({
  syncRefsForRem: (id: string) => syncRefsMock(id),
}))

import {
  buildSharePayload,
  findShareableRootRem,
  importSharePayload,
  validateSharePayload,
} from '@/lib/share/bundle'

function makeRem(overrides: Partial<Rem> & Pick<Rem, 'id' | 'type' | 'content'>): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 10,
    updatedHlc: '000001-dev',
    deletedAt: null,
    ...overrides,
  }
}

function makeCard(overrides: Partial<Card> & Pick<Card, 'id' | 'remId'>): Card {
  return {
    cardType: 'basic',
    direction: 'forward',
    clozeIndex: null,
    prompt: 'Question',
    answer: 'Answer',
    stableKey: 'basic:forward',
    fsrsState: 'review',
    stability: 42,
    difficulty: 4.5,
    elapsedDays: 10,
    scheduledDays: 20,
    reps: 9,
    lapses: 1,
    learningSteps: 0,
    dueAt: 9_999_999,
    lastReviewedAt: 1_234_567,
    suspended: true,
    updatedHlc: '000002-dev',
    deletedAt: null,
    ...overrides,
  }
}

describe('share bundle build, validation, and import', () => {
  beforeEach(() => {
    remsPut.mockClear()
    cardsPut.mockClear()
    exportMediaMock.mockReset()
    exportMediaMock.mockResolvedValue([])
    importMediaMock.mockClear()
    syncRefsMock.mockClear()
    existingRems.length = 0
  })

  it('finds nearest shareable root from a zoomed bullet', () => {
    const folder = makeRem({ id: 'f1', type: 'folder', content: 'Bio' })
    const doc = makeRem({ id: 'd1', parentId: 'f1', type: 'document', content: 'Cells' })
    const b1 = makeRem({ id: 'b1', parentId: 'd1', type: 'bullet', content: 'Nucleus' })
    const b2 = makeRem({ id: 'b2', parentId: 'b1', type: 'bullet', content: 'DNA' })

    expect(findShareableRootRem([folder, doc, b1, b2], b2)?.id).toBe('d1')
    expect(findShareableRootRem([folder, doc, b1, b2], folder)?.id).toBe('f1')
  })

  it('strips FSRS state, drops external portals, and packages subtree cleanly', async () => {
    const privateDoc = makeRem({ id: 'priv', type: 'document', content: 'Secret Diary' })
    const doc = makeRem({ id: 'doc', parentId: 'folder-p', type: 'document', content: 'Public Study' })
    const b1 = makeRem({ id: 'b1', parentId: 'doc', type: 'bullet', content: 'A :: B' })
    const b2 = makeRem({ id: 'b2', parentId: 'b1', type: 'bullet', content: 'Child' })
    const externalPortal = makeRem({
      id: 'p-ext',
      parentId: 'doc',
      type: 'portal',
      content: '',
      portalTargetId: 'priv',
    })
    const internalPortal = makeRem({
      id: 'p-int',
      parentId: 'doc',
      type: 'portal',
      content: '',
      portalTargetId: 'b1',
    })

    const card = makeCard({
      id: 'c1',
      remId: 'b1',
      cardType: 'multiline',
      items: [
        { remId: 'b2', text: 'Child', depth: 0 },
        { remId: 'priv', text: 'Leaked', depth: 0 },
      ],
    })

    const payload = await buildSharePayload({
      rootRem: doc,
      allRems: [privateDoc, doc, b1, b2, externalPortal, internalPortal],
      allCards: [card],
    })

    expect(payload.rootRemId).toBe('doc')
    expect(payload.rems.find((r) => r.id === 'doc')?.parentId).toBeNull()
    expect(payload.rems.some((r) => r.id === 'p-ext')).toBe(false)
    expect(payload.rems.some((r) => r.id === 'p-int')).toBe(true)

    expect(payload.cards).toHaveLength(1)
    const exportedCard = payload.cards[0] as unknown as Record<string, unknown>
    expect(exportedCard.fsrsState).toBeUndefined()
    expect(exportedCard.stability).toBeUndefined()
    expect(exportedCard.reps).toBeUndefined()
    expect(exportedCard.dueAt).toBeUndefined()
    expect(payload.cards[0].items).toEqual([{ remId: 'b2', text: 'Child', depth: 0 }])
  })

  it('rejects malformed payloads and sanitizes unsafe image URLs', () => {
    expect(() => validateSharePayload({ app: 'other' })).toThrow()

    const sanitized = validateSharePayload({
      app: 'openCard',
      kind: 'share',
      version: 1,
      createdAt: 100,
      rootRemId: 'doc',
      rootType: 'document',
      title: 'Test',
      rems: [
        {
          id: 'doc',
          parentId: null,
          orderKey: 'a0',
          type: 'document',
          content: 'Test',
          portalTargetId: null,
          collapsed: false,
          tags: [],
          occlusion: {
            imageSrc: 'javascript:alert(1)',
            mode: 'hide_all_guess_one',
            masks: [],
          },
        },
      ],
      cards: [],
    })

    expect(sanitized.rems[0].occlusion).toBeUndefined()
  })

  it('imports with remapped IDs (including card.items), fresh FSRS state, and no collisions across repeated imports', async () => {
    const payload = validateSharePayload({
      app: 'openCard',
      kind: 'share',
      version: 1,
      createdAt: 100,
      rootRemId: 'doc-src',
      rootType: 'document',
      title: 'Shared Deck',
      rems: [
        {
          id: 'doc-src',
          parentId: null,
          orderKey: 'a0',
          type: 'document',
          content: 'Shared Deck',
          portalTargetId: null,
          collapsed: false,
          tags: [],
        },
        {
          id: 'b-src',
          parentId: 'doc-src',
          orderKey: 'a0',
          type: 'bullet',
          content: 'List:::',
          portalTargetId: null,
          collapsed: false,
          tags: ['bio'],
        },
        {
          id: 'b-child',
          parentId: 'b-src',
          orderKey: 'a0',
          type: 'bullet',
          content: 'Item 1',
          portalTargetId: null,
          collapsed: false,
          tags: [],
        },
      ],
      cards: [
        {
          id: 'card-src',
          remId: 'b-src',
          cardType: 'multiline',
          direction: 'forward',
          clozeIndex: null,
          prompt: 'List',
          answer: 'Item 1',
          items: [{ remId: 'b-child', text: 'Item 1', depth: 0 }],
        },
      ],
      mediaAssets: [
        {
          id: 'img-1',
          mimeType: 'image/png',
          dataBase64: 'AQID',
          size: 3,
          width: 10,
          height: 10,
          createdAt: 1,
        },
      ],
    })

    const res1 = await importSharePayload(payload)
    const insertedRems1 = remsPut.mock.calls[0]?.[0] ?? []
    const insertedCards1 = cardsPut.mock.calls[0]?.[0] ?? []

    expect(res1.rootRemId).not.toBe('doc-src')
    expect(insertedRems1).toHaveLength(3)
    expect(insertedCards1).toHaveLength(1)
    expect(insertedCards1[0].fsrsState).toBe('new')
    expect(insertedCards1[0].reps).toBe(0)
    expect(insertedCards1[0].suspended).toBe(false)

    const mappedChild = insertedRems1.find((r) => r.content === 'Item 1')!
    expect(insertedCards1[0].items?.[0]?.remId).toBe(mappedChild.id)
    expect(importMediaMock).toHaveBeenCalledTimes(1)
    expect(syncRefsMock).toHaveBeenCalledTimes(2)

    const res2 = await importSharePayload(payload)
    expect(res2.rootRemId).not.toBe(res1.rootRemId)
  })

  it('preserves valid covers on documents/folders and rejects unsafe cover URLs', async () => {
    const doc = makeRem({
      id: 'doc-cover',
      type: 'document',
      content: 'With Cover',
      cover: { src: 'media:cover_abc', positionY: 32 },
    })
    const payload = await buildSharePayload({
      rootRem: doc,
      allRems: [doc],
      allCards: [],
      includeMedia: true,
    })

    expect(exportMediaMock).toHaveBeenCalledTimes(1)
    expect(payload.rems[0]?.cover).toEqual({
      src: 'media:cover_abc',
      positionY: 32,
    })

    const validated = validateSharePayload({
      ...payload,
      rems: [
        payload.rems[0],
        {
          id: 'doc-bad-cover',
          parentId: 'doc-cover',
          orderKey: 'a1',
          type: 'document',
          content: 'Unsafe',
          portalTargetId: null,
          collapsed: false,
          tags: [],
          cover: { src: 'javascript:alert(1)', positionY: 50 },
        },
        {
          id: 'bullet-cover',
          parentId: 'doc-cover',
          orderKey: 'a2',
          type: 'bullet',
          content: 'Bullet',
          portalTargetId: null,
          collapsed: false,
          tags: [],
          cover: { src: 'preset:mountains', positionY: 50 },
        },
      ],
    })

    expect(validated.rems[0]?.cover).toEqual({
      src: 'media:cover_abc',
      positionY: 32,
    })
    expect(validated.rems[1]?.cover).toBeUndefined()
    expect(validated.rems[2]?.cover).toBeUndefined()
  })
})
