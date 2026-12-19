import { describe, expect, it } from 'vitest'
import {
  extractDocumentOutline,
  extractDocumentTodos,
} from '@/lib/documentOutline'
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

describe('extractDocumentTodos', () => {
  it('extracts 4-state todos in DFS order with clean text, counts, and ancestorIds', () => {
    const doc = makeRem('doc1', null, 'a0', 'Study Plan', { type: 'document' })
    const h1 = makeRem('h1', 'doc1', 'a0', '# Week 1', { collapsed: true })
    const t1 = makeRem('t1', 'h1', 'a0', '- [/] Read **chapter 3**')
    const t2 = makeRem('t2', 't1', 'a0', '- [x] Review [[rem:x1|Notes|Cards]]')
    const t3 = makeRem('t3', 'h1', 'a1', '- [ ] Practice {{c1::quiz::mock}}')
    const t4 = makeRem('t4', 'doc1', 'a1', '- [-] Optional reading')
    const portal = makeRem('p1', 'doc1', 'a2', '- [ ] Portal todo', {
      type: 'portal',
      portalTargetId: 'other',
    })
    const deleted = makeRem('d1', 'doc1', 'a3', '- [ ] Deleted', {
      deletedAt: 1,
    })

    const summary = extractDocumentTodos(
      [doc, h1, t1, t2, t3, t4, portal, deleted],
      'doc1',
    )

    expect(summary).toEqual({
      items: [
        {
          remId: 't1',
          status: 'in_progress',
          text: 'Read chapter 3',
          depth: 1,
          ancestorIds: ['h1'],
        },
        {
          remId: 't2',
          status: 'done',
          text: 'Review Cards',
          depth: 2,
          ancestorIds: ['h1', 't1'],
        },
        {
          remId: 't3',
          status: 'todo',
          text: 'Practice quiz',
          depth: 1,
          ancestorIds: ['h1'],
        },
        {
          remId: 't4',
          status: 'cancelled',
          text: 'Optional reading',
          depth: 0,
          ancestorIds: [],
        },
      ],
      todo: 1,
      inProgress: 1,
      done: 1,
      cancelled: 1,
      activeTotal: 3,
    })
  })
})
