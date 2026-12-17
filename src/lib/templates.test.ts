import { describe, expect, it } from 'vitest'
import {
  BUILTIN_TEMPLATES,
  extractTemplateTreeFromRem,
  resolveTemplatePlaceholders,
} from '@/lib/templates'
import type { Rem } from '@/types/domain'

function makeRem(
  id: string,
  parentId: string | null,
  orderKey: string,
  content: string,
  type: Rem['type'] = 'bullet',
): Rem {
  return {
    id,
    parentId,
    orderKey,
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

describe('templates', () => {
  it('provides built-in templates and resolves date placeholders', () => {
    expect(BUILTIN_TEMPLATES.length).toBeGreaterThanOrEqual(4)
    const d = new Date(2026, 11, 16)
    expect(resolveTemplatePlaceholders('# Lecture · {{date}}', d)).toBe(
      '# Lecture · 2026-12-16',
    )
  })

  it('extracts nested bullet tree from a template document', () => {
    const doc = makeRem('t1', null, 'a0', 'My Template', 'document')
    const b1 = makeRem('b1', 't1', 'a0', '## Summary')
    const b1a = makeRem('b1a', 'b1', 'a0', 'Key idea :: ')
    const portal = makeRem('p1', 't1', 'a1', '', 'portal')

    expect(extractTemplateTreeFromRem([doc, b1a, b1, portal], 't1')).toEqual([
      {
        content: '## Summary',
        children: [{ content: 'Key idea :: ' }],
      },
    ])
  })
})
