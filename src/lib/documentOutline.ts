import { parseBulletBlock } from '@/lib/markdownParser'
import { buildSortedActiveChildrenMap } from '@/lib/tree'
import type { Rem } from '@/types/domain'

export interface OutlineHeadingItem {
  remId: string
  level: 1 | 2 | 3
  text: string
  depth: number
  ancestorIds: string[]
}

function cleanHeadingText(raw: string): string {
  return raw
    .replace(/\[\[rem:[^|\]]+\|([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[rem:[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '$1')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(
      /==(?:(?:yellow|red|green|blue|purple|orange):)?([^=]+)==/g,
      '$1',
    )
    .trim()
}

export function extractDocumentOutline(
  allRems: Rem[],
  rootRemId: string,
): OutlineHeadingItem[] {
  const childrenByParent = buildSortedActiveChildrenMap(allRems)
  const items: OutlineHeadingItem[] = []
  const visited = new Set<string>([rootRemId])

  function walk(parentId: string, depth: number, ancestorIds: string[]) {
    const children = childrenByParent.get(parentId) ?? []
    for (const child of children) {
      if (child.type !== 'bullet' || visited.has(child.id)) continue
      visited.add(child.id)

      const block = parseBulletBlock(child.content)
      if (block.kind === 'h1' || block.kind === 'h2' || block.kind === 'h3') {
        const level: 1 | 2 | 3 =
          block.kind === 'h1' ? 1 : block.kind === 'h2' ? 2 : 3
        const cleaned = cleanHeadingText(block.text)
        items.push({
          remId: child.id,
          level,
          text: cleaned || 'Untitled Heading',
          depth,
          ancestorIds: [...ancestorIds],
        })
      }

      walk(child.id, depth + 1, [...ancestorIds, child.id])
    }
  }

  walk(rootRemId, 0, [])
  return items
}
