import { describe, expect, it } from 'vitest'
import { extractDocumentOutline } from '@/lib/documentOutline'
import type { Rem } from '@/types/domain'

function makeRem(
  id: string,
  parentId: string | null,
  orderKey: string,
  content: string,
  extra?: Partial<Rem>,
): Rem {
  return {
    id,
    parentId,
    orderKey,
    type: 'bullet',
    content,
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 0,
    updatedHlc: '0',
    deletedAt: null,
    ...extra,
  }
}

describe('extractDocumentOutline', () => {
  it('extracts headings in DFS order with clean labels and ancestorIds', () => {
    const doc = makeRem('doc1', null, 'a0', 'Cardiology', { type: 'document' })
    const h1 = makeRem('b1', 'doc1', 'a0', '# **Heart** Failure')
    const p1 = makeRem('b2', 'b1', 'a0', 'Normal note', { collapsed: true })
    const h2 = makeRem('b3', 'b2', 'a0', '## [[rem:x1|RAAS System|RAAS]]')
    const h3 = makeRem('b4', 'b3', 'a0', '### {{c1::Aldosterone::hormone}}')
    const portal = makeRem('p1', 'doc1', 'a1', '', { type: 'portal', portalTargetId: 'other' })
    const deleted = makeRem('d1', 'doc1', 'a2', '# Deleted', { deletedAt: 1 })

    const outline = extractDocumentOutline(
      [doc, h3, h1, p1, h2, portal, deleted],
      'doc1',
    )

    expect(outline).toEqual([
      {
        remId: 'b1',
        level: 1,
        text: 'Heart Failure',
        depth: 0,
        ancestorIds: [],
      },
      {
        remId: 'b3',
        level: 2,
        text: 'RAAS',
        depth: 2,
        ancestorIds: ['b1', 'b2'],
      },
      {
        remId: 'b4',
        level: 3,
        text: 'Aldosterone',
        depth: 3,
        ancestorIds: ['b1', 'b2', 'b3'],
      },
    ])
  })
})
