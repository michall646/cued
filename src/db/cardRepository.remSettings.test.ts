import { describe, expect, it } from 'vitest'
import { getScopeQueueStatus } from '@/db/cardRepository'
import { createInitialCardSchedule } from '@/lib/fsrsEngine'
import type { Card, Rem, ReviewLog } from '@/types/domain'

function makeRem(overrides: Partial<Rem> & { id: string }): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    type: 'document',
    content: overrides.id,
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 1000,
    updatedHlc: '000000001-0000',
    deletedAt: null,
    ...overrides,
  }
}

function makeCard(overrides: Partial<Card> & { id: string; remId: string }): Card {
  const now = 1_700_000_000_000
  return {
    cardType: 'basic',
    direction: 'forward',
    clozeIndex: null,
    prompt: `Q:${overrides.id}`,
    answer: `A:${overrides.id}`,
    ...createInitialCardSchedule(now),
    dueAt: now - 1000,
    suspended: false,
    updatedHlc: '000000001-0000',
    deletedAt: null,
    ...overrides,
  }
}

describe('cardRepository with hierarchical RemSettings', () => {
  const now = 1_700_000_000_000

  it('applies per-folder dailyNewLimit independently from sibling folder usage', () => {
    const folderA = makeRem({
      id: 'folder-a',
      type: 'folder',
      orderKey: 'a0',
      settings: { scheduler: { dailyNewLimit: 1 } },
    })
    const docA = makeRem({
      id: 'doc-a',
      parentId: 'folder-a',
      type: 'document',
      orderKey: 'a0',
    })
    const bA1 = makeRem({ id: 'b-a1', parentId: 'doc-a', type: 'bullet', orderKey: 'a0' })
    const bA2 = makeRem({ id: 'b-a2', parentId: 'doc-a', type: 'bullet', orderKey: 'a1' })

    const folderB = makeRem({
      id: 'folder-b',
      type: 'folder',
      orderKey: 'a1',
      settings: { scheduler: { dailyNewLimit: 2 } },
    })
    const docB = makeRem({
      id: 'doc-b',
      parentId: 'folder-b',
      type: 'document',
      orderKey: 'a0',
    })
    const bB1 = makeRem({ id: 'b-b1', parentId: 'doc-b', type: 'bullet', orderKey: 'a0' })
    const bB2 = makeRem({ id: 'b-b2', parentId: 'doc-b', type: 'bullet', orderKey: 'a1' })

    const cards = [
      makeCard({ id: 'c-a1', remId: 'b-a1' }),
      makeCard({ id: 'c-a2', remId: 'b-a2' }),
      makeCard({ id: 'c-b1', remId: 'b-b1' }),
      makeCard({ id: 'c-b2', remId: 'b-b2' }),
    ]

    // c-a1 was already studied today as new
    const todayLogs: ReviewLog[] = [
      {
        id: 'log-1',
        cardId: 'c-a1',
        rating: 3,
        elapsedMs: 1000,
        reviewedAt: now - 500,
        stateBefore: 'new',
        stateAfter: 'learning',
      },
    ]
    cards[0] = {
      ...cards[0],
      reps: 1,
      fsrsState: 'learning',
      lastReviewedAt: now - 500,
      dueAt: now + 600_000,
    }

    const rems = [folderA, docA, bA1, bA2, folderB, docB, bB1, bB2]

    // Folder A exhausted its 1 new/day limit, while Folder B still gets 2 new cards!
    const statusA = getScopeQueueStatus({
      allRems: rems,
      allCards: cards,
      scopeRemId: 'folder-a',
      dailyNewLimit: 10,
      todayReviewLogs: todayLogs,
      now,
    })
    expect(statusA.queue).toHaveLength(0)
    expect(statusA.deferralReason).toBe('daily_limit')

    const statusAll = getScopeQueueStatus({
      allRems: rems,
      allCards: cards,
      dailyNewLimit: 10,
      todayReviewLogs: todayLogs,
      now,
    })
    expect(statusAll.queue.map((c) => c.id).sort()).toEqual(['c-b1', 'c-b2'])
  })

  it('allows explicit dailyNewLimit: 0 on a folder to override non-zero global limit', () => {
    const folder = makeRem({
      id: 'unlimited-folder',
      type: 'folder',
      settings: { scheduler: { dailyNewLimit: 0 } },
    })
    const doc = makeRem({
      id: 'doc',
      parentId: 'unlimited-folder',
      type: 'document',
    })
    const b1 = makeRem({ id: 'b1', parentId: 'doc', type: 'bullet', orderKey: 'a0' })
    const b2 = makeRem({ id: 'b2', parentId: 'doc', type: 'bullet', orderKey: 'a1' })
    const b3 = makeRem({ id: 'b3', parentId: 'doc', type: 'bullet', orderKey: 'a2' })

    const cards = [
      makeCard({ id: 'c1', remId: 'b1' }),
      makeCard({ id: 'c2', remId: 'b2' }),
      makeCard({ id: 'c3', remId: 'b3' }),
    ]

    const status = getScopeQueueStatus({
      allRems: [folder, doc, b1, b2, b3],
      allCards: cards,
      scopeRemId: 'unlimited-folder',
      dailyNewLimit: 1,
      now,
    })

    expect(status.queue).toHaveLength(3)
  })

  it('applies per-folder dailyReviewLimit', () => {
    const folder = makeRem({
      id: 'capped-folder',
      type: 'folder',
      settings: { scheduler: { dailyReviewLimit: 1 } },
    })
    const doc = makeRem({
      id: 'doc',
      parentId: 'capped-folder',
      type: 'document',
    })
    const b1 = makeRem({ id: 'b1', parentId: 'doc', type: 'bullet', orderKey: 'a0' })
    const b2 = makeRem({ id: 'b2', parentId: 'doc', type: 'bullet', orderKey: 'a1' })

    const cards = [
      makeCard({ id: 'c1', remId: 'b1', reps: 2, fsrsState: 'review' }),
      makeCard({ id: 'c2', remId: 'b2', reps: 2, fsrsState: 'review' }),
    ]

    const status = getScopeQueueStatus({
      allRems: [folder, doc, b1, b2],
      allCards: cards,
      scopeRemId: 'capped-folder',
      dailyReviewLimit: 50,
      now,
    })

    expect(status.queue).toHaveLength(1)
    expect(status.deferredByDailyLimitCount).toBe(1)
  })

  it('applies folder reviewOrder override unless forceReviewOrder is true', () => {
    const folder = makeRem({
      id: 'ordered-folder',
      type: 'folder',
      settings: { scheduler: { reviewOrder: 'document_order' } },
    })
    const doc = makeRem({ id: 'doc', parentId: 'ordered-folder', type: 'document' })
    const b1 = makeRem({ id: 'b1', parentId: 'doc', type: 'bullet', orderKey: 'a0' })
    const b2 = makeRem({ id: 'b2', parentId: 'doc', type: 'bullet', orderKey: 'a1' })
    const b3 = makeRem({ id: 'b3', parentId: 'doc', type: 'bullet', orderKey: 'a2' })

    const cards = [
      makeCard({ id: 'c3', remId: 'b3', reps: 1, fsrsState: 'review' }),
      makeCard({ id: 'c1', remId: 'b1', reps: 1, fsrsState: 'review' }),
      makeCard({ id: 'c2', remId: 'b2', reps: 1, fsrsState: 'review' }),
    ]

    const rems = [folder, doc, b1, b2, b3]

    const status = getScopeQueueStatus({
      allRems: rems,
      allCards: cards,
      scopeRemId: 'ordered-folder',
      reviewOrder: 'random',
      shuffleSeed: 'seed-1',
      now,
    })
    expect(status.queue.map((c) => c.id)).toEqual(['c1', 'c2', 'c3'])

    const forced = getScopeQueueStatus({
      allRems: rems,
      allCards: cards,
      scopeRemId: 'ordered-folder',
      reviewOrder: 'shortest_interval',
      forceReviewOrder: true,
      now,
    })
    expect(forced.queue).toHaveLength(3)
  })

  it('applies per-folder burySiblings: false while sibling folders still bury', () => {
    const noBuryFolder = makeRem({
      id: 'no-bury',
      type: 'folder',
      orderKey: 'a0',
      settings: { scheduler: { burySiblings: false } },
    })
    const doc1 = makeRem({ id: 'doc1', parentId: 'no-bury', type: 'document' })
    const b1 = makeRem({ id: 'b1', parentId: 'doc1', type: 'bullet' })

    const buryFolder = makeRem({
      id: 'bury',
      type: 'folder',
      orderKey: 'a1',
    })
    const doc2 = makeRem({ id: 'doc2', parentId: 'bury', type: 'document' })
    const b2 = makeRem({ id: 'b2', parentId: 'doc2', type: 'bullet' })

    const cards = [
      makeCard({ id: 'c1-fwd', remId: 'b1', direction: 'forward' }),
      makeCard({ id: 'c1-rev', remId: 'b1', direction: 'reverse' }),
      makeCard({ id: 'c2-fwd', remId: 'b2', direction: 'forward' }),
      makeCard({ id: 'c2-rev', remId: 'b2', direction: 'reverse' }),
    ]

    const status = getScopeQueueStatus({
      allRems: [noBuryFolder, doc1, b1, buryFolder, doc2, b2],
      allCards: cards,
      burySiblings: true,
      reviewOrder: 'document_order',
      now,
    })

    // Both cards from b1 appear (burySiblings: false), only 1 card from b2 appears (burySiblings: true)
    expect(status.queue.map((c) => c.id)).toEqual(['c1-fwd', 'c1-rev', 'c2-fwd'])
  })
})
