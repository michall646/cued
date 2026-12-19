import { describe, expect, it } from 'vitest'
import { collectExtraCardDetails } from '@/lib/extraCardDetail'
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

describe('collectExtraCardDetails', () => {
  it('collects nested bullet children in DFS order for basic, cloze, and occlusion cards', () => {
    const parent = makeRem('p1', 'doc1', 'a0', 'ACE inhibitors :: block ACE')
    const c1 = makeRem('c1', 'p1', 'a0', 'Mnemonic: PRIL drugs')
    const c1a = makeRem('c1a', 'c1', 'a0', 'Lisinopril, Enalapril')
    const c2 = makeRem('c2', 'p1', 'a1', 'Side effect: cough & angioedema')
    const portal = makeRem('port1', 'p1', 'a2', '', { type: 'portal', portalTargetId: 'other' })
    const deleted = makeRem('del1', 'p1', 'a3', 'Removed note', { deletedAt: 100 })
    const all = [c2, c1a, parent, c1, portal, deleted]

    expect(collectExtraCardDetails(all, 'p1', 'basic')).toEqual([
      { remId: 'c1', text: 'Mnemonic: PRIL drugs', depth: 0 },
      { remId: 'c1a', text: 'Lisinopril, Enalapril', depth: 1 },
      { remId: 'c2', text: 'Side effect: cough & angioedema', depth: 0 },
    ])
    expect(collectExtraCardDetails(all, 'p1', 'cloze')).toHaveLength(3)
    expect(collectExtraCardDetails(all, 'p1', 'image_occlusion')).toHaveLength(3)
  })

  it('returns empty for multiline, ordered_list, table, or hideExtraDetail=true', () => {
    const parent = makeRem('p1', 'doc1', 'a0', 'Parent :: Child')
    const child = makeRem('c1', 'p1', 'a0', 'Extra note')
    expect(collectExtraCardDetails([parent, child], 'p1', 'multiline')).toEqual([])
    expect(collectExtraCardDetails([parent, child], 'p1', 'ordered_list')).toEqual([])
    expect(collectExtraCardDetails([parent, child], 'p1', 'table')).toEqual([])

    const hiddenParent = { ...parent, hideExtraDetail: true }
    expect(collectExtraCardDetails([hiddenParent, child], 'p1', 'basic')).toEqual([])
  })
})
