import { buildSortedActiveChildrenMap } from '@/lib/tree'
import type { CardType, Rem, StructuredCardItem } from '@/types/domain'

const EXTRA_DETAIL_CARD_TYPES: ReadonlySet<CardType> = new Set([
  'basic',
  'cloze',
  'image_occlusion',
])

export function collectExtraCardDetails(
  allRems: Rem[],
  remId: string,
  cardType: CardType,
  maxDepth = 3,
): StructuredCardItem[] {
  if (!EXTRA_DETAIL_CARD_TYPES.has(cardType)) return []

  const sourceRem = allRems.find(
    (r) => r.id === remId && r.deletedAt === null,
  )
  if (!sourceRem || sourceRem.hideExtraDetail) return []

  const childrenByParent = buildSortedActiveChildrenMap(allRems)
  const items: StructuredCardItem[] = []
  const visited = new Set<string>([remId])

  function walk(parentId: string, depth: number) {
    if (depth >= maxDepth) return
    const children = childrenByParent.get(parentId) ?? []
    for (const child of children) {
      if (child.type !== 'bullet' || visited.has(child.id)) continue
      visited.add(child.id)
      const trimmed = child.content.trim()
      if (trimmed) {
        items.push({ remId: child.id, text: trimmed, depth })
        walk(child.id, depth + 1)
      } else {
        walk(child.id, depth)
      }
    }
  }

  walk(remId, 0)
  return items
}
