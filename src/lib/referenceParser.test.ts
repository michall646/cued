import { describe, expect, it } from 'vitest'
import {
  buildRemReferences,
  extractTags,
  extractWikiLinks,
  extractWikiLinkTitles,
  findBacklinks,
  formatWikiLinkRaw,
  parseWikiLinkTarget,
  resolveRemByTitle,
  resolveWikiLink,
  resolveWikiLinksToPlainMarkdown,
} from '@/lib/referenceParser'
import type { Rem, RemTableData } from '@/types/domain'

function makeRem(id: string, content: string, type: Rem['type'] = 'bullet'): Rem {
  return {
    id,
    parentId: null,
    orderKey: 'a0',
    type,
    content,
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 0,
    updatedHlc: '0',
    deletedAt: null,
  }
}

describe('referenceParser', () => {
  it('extracts unique wiki link titles and tags', () => {
    const text = 'Compare [[Mitochondria]] with [[Chloroplast]] and [[Mitochondria]] #biology #high-yield'
    expect(extractWikiLinkTitles(text)).toEqual(['Mitochondria', 'Chloroplast'])
    expect(extractTags(text)).toEqual(['biology', 'high-yield'])
  })

  it('resolves references preferring documents and finds backlinks', () => {
    const doc = makeRem('doc1', 'Mitochondria', 'document')
    const bulletSame = makeRem('b0', 'Mitochondria', 'bullet')
    const refBullet = makeRem('b1', 'Powerhouse is [[Mitochondria]]', 'bullet')

    const all = [bulletSame, doc, refBullet]
    expect(resolveRemByTitle(all, 'mitochondria')?.id).toBe('doc1')
    expect(findBacklinks(all, doc).map((r) => r.id)).toEqual(['b1'])
  })

  it('builds deduplicated remRefs from content and tables while skipping portals, self-links, and deleted/purged rems', () => {
    const doc = makeRem('doc1', 'Cell Biology', 'document')
    const bulletSameTitle = makeRem('b-same', 'Cell Biology', 'bullet')
    const targetBullet = makeRem('b-target', 'ATP', 'bullet')
    const sourceBullet = makeRem(
      'b-src',
      'See [[Cell Biology]], [[ATP]], [[Cell Biology]], and [[b-src]]',
      'bullet',
    )
    const selfRefBullet = makeRem('b-self', 'Link to [[SelfNote]]', 'bullet')
    const selfNamed = makeRem('b-self2', 'SelfNote', 'document')
    const portal = makeRem('p1', '[[Cell Biology]]', 'portal')
    const deletedSource = {
      ...makeRem('b-del', '[[Cell Biology]]', 'bullet'),
      deletedAt: 100,
    }
    const deletedTarget = {
      ...makeRem('doc-del', 'DeletedDoc', 'document'),
      deletedAt: 100,
    }
    const purgedTarget = {
      ...makeRem('doc-purged', 'PurgedDoc', 'document'),
      deletedAt: 100,
      purgedAt: 200,
    }
    const linkToDeleted = makeRem(
      'b-link-del',
      'Links [[DeletedDoc]] and [[PurgedDoc]]',
      'bullet',
    )

    const tableData: RemTableData = {
      title: 'Bio Table',
      rowHeaderLabel: 'Term',
      rowHeaderWidth: 160,
      columns: [
        {
          id: 'c1',
          title: 'Notes',
          type: 'text',
          align: 'left',
          width: 200,
          srEnabled: false,
          srDirection: 'forward',
          srPattern: 'key_to_cell',
        },
      ],
      rows: [
        {
          id: 'r1',
          label: '[[ATP]]',
          cells: {
            c1: { value: 'Inside [[Cell Biology]]' },
          },
        },
      ],
      showHeaderRow: true,
      highlightRowHeaders: true,
      density: 'comfortable',
    }
    const tableBullet: Rem = {
      ...makeRem('b-table', 'Bio Table', 'bullet'),
      table: tableData,
    }

    const refs = buildRemReferences(
      [
        bulletSameTitle,
        doc,
        targetBullet,
        sourceBullet,
        selfRefBullet,
        selfNamed,
        portal,
        deletedSource,
        deletedTarget,
        purgedTarget,
        linkToDeleted,
        tableBullet,
      ],
      12345,
    )

    const pairs = refs.map((r) => `${r.sourceRemId}->${r.targetRemId}`).sort()
    expect(pairs).toEqual([
      'b-self->b-self2',
      'b-src->b-target',
      'b-src->doc1',
      'b-table->b-target',
      'b-table->doc1',
    ])
    expect(refs.every((r) => r.createdAt === 12345)).toBe(true)
  })

  it('parses, formats, and resolves ID-backed wiki links and aliases', () => {
    expect(parseWikiLinkTarget('rem:doc1|Old Name|MI')).toEqual({
      targetId: 'doc1',
      title: 'Old Name',
      alias: 'MI',
      raw: 'rem:doc1|Old Name|MI',
    })
    expect(parseWikiLinkTarget('Heart Attack|MI')).toEqual({
      targetId: null,
      title: 'Heart Attack',
      alias: 'MI',
      raw: 'Heart Attack|MI',
    })
    expect(
      formatWikiLinkRaw({
        targetId: 'doc1',
        title: 'Myocardial Infarction',
        alias: 'MI',
      }),
    ).toBe('rem:doc1|Myocardial Infarction|MI')
    expect(formatWikiLinkRaw({ title: 'Plain Note' })).toBe('Plain Note')

    const renamedDoc: Rem = {
      ...makeRem('doc1', 'Myocardial Infarction', 'document'),
      aliases: ['MI', 'Heart Attack'],
    }
    const idLinkedBullet = makeRem(
      'b1',
      'See [[rem:doc1|Old Title|MI]] for details',
      'bullet',
    )
    const aliasLinkedBullet = makeRem('b2', 'Also [[Heart Attack]]', 'bullet')
    const all = [renamedDoc, idLinkedBullet, aliasLinkedBullet]

    expect(extractWikiLinks(idLinkedBullet.content)).toHaveLength(1)
    expect(resolveWikiLink(all, 'rem:doc1|Old Title')?.id).toBe('doc1')
    expect(resolveRemByTitle(all, 'mi')?.id).toBe('doc1')
    expect(findBacklinks(all, renamedDoc).map((r) => r.id)).toEqual(['b1', 'b2'])

    const remById = new Map(all.map((r) => [r.id, r]))
    expect(
      resolveWikiLinksToPlainMarkdown(idLinkedBullet.content, remById),
    ).toBe('See [[Myocardial Infarction|MI]] for details')
  })
})
