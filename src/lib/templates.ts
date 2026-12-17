import { buildSortedActiveChildrenMap, todayIsoDate } from '@/lib/tree'
import type { Rem } from '@/types/domain'

export interface TemplateBulletSpec {
  content: string
  children?: TemplateBulletSpec[]
}

export interface StudyTemplate {
  id: string
  name: string
  description: string
  isBuiltin: boolean
  sourceRemId?: string
  items: TemplateBulletSpec[]
}

export const BUILTIN_TEMPLATES: ReadonlyArray<StudyTemplate> = [
  {
    id: 'builtin-lecture-notes',
    name: 'Lecture Notes',
    description: 'Structured lecture summary, key concepts, and review questions',
    isBuiltin: true,
    items: [
      { content: '# Lecture · {{date}}' },
      {
        content: '## Core Takeaways',
        children: [
          { content: 'Main thesis :: ' },
          { content: 'Key mechanism :::', children: [{ content: '' }] },
        ],
      },
      {
        content: '## Definitions & Terms',
        children: [{ content: 'Term <> Definition' }],
      },
      {
        content: '## Open Questions',
        children: [{ content: '- [ ] Review unclear points' }],
      },
    ],
  },
  {
    id: 'builtin-concept-deep-dive',
    name: 'Concept Deep-Dive',
    description: 'Definition, intuition, worked example, and common pitfalls',
    isBuiltin: true,
    items: [
      { content: '## Concept Overview' },
      { content: 'Definition <> ' },
      { content: 'Why it matters :: ' },
      {
        content: '### Key Properties :::',
        children: [{ content: 'Property 1' }, { content: 'Property 2' }],
      },
      {
        content: '### Example & Edge Cases',
        children: [{ content: 'Common misconception :: ' }],
      },
    ],
  },
  {
    id: 'builtin-drug-clinical-profile',
    name: 'Drug / Clinical Profile',
    description: 'Pharmacology or clinical syndrome slots ready for active recall',
    isBuiltin: true,
    items: [
      { content: '## Clinical Profile' },
      { content: 'Class :: ' },
      { content: 'Mechanism of action :: ' },
      {
        content: 'Indications :::',
        children: [{ content: 'Primary indication' }],
      },
      {
        content: 'Adverse effects :::',
        children: [{ content: 'High-yield side effect' }],
      },
      { content: 'Contraindications :: ' },
    ],
  },
  {
    id: 'builtin-theorem-proof',
    name: 'Theorem & Proof',
    description: 'Statement, hypotheses, ordered proof steps, and applications',
    isBuiltin: true,
    items: [
      { content: '## Theorem Statement' },
      { content: 'Statement :: ' },
      { content: 'Prerequisites / Hypotheses :: ' },
      {
        content: 'Proof steps ::1',
        children: [
          { content: 'Setup & assumptions' },
          { content: 'Core deduction' },
          { content: 'Conclusion' },
        ],
      },
      { content: 'Counterexample when hypothesis fails :: ' },
    ],
  },
]

export function resolveTemplatePlaceholders(
  text: string,
  date = new Date(),
): string {
  return text.replace(/\{\{date\}\}/gi, todayIsoDate(date))
}

export function extractTemplateTreeFromRem(
  allRems: Rem[],
  rootRemId: string,
): TemplateBulletSpec[] {
  const childrenByParent = buildSortedActiveChildrenMap(allRems)
  const visited = new Set<string>([rootRemId])

  function walk(parentId: string): TemplateBulletSpec[] {
    const children = childrenByParent.get(parentId) ?? []
    const out: TemplateBulletSpec[] = []
    for (const child of children) {
      if (child.type !== 'bullet' || visited.has(child.id)) continue
      visited.add(child.id)
      const nested = walk(child.id)
      out.push({
        content: child.content,
        ...(nested.length > 0 ? { children: nested } : {}),
      })
    }
    return out
  }

  return walk(rootRemId)
}
