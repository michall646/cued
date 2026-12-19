import { parseBulletBlock, type TodoStatus } from '@/lib/markdownParser'
import { buildSortedActiveChildrenMap } from '@/lib/tree'
import type { Rem } from '@/types/domain'

export interface OutlineJumpTarget {
  remId: string
  ancestorIds: string[]
}

export interface OutlineHeadingItem extends OutlineJumpTarget {
  level: 1 | 2 | 3
  text: string
  depth: number
}

export interface OutlineTodoItem extends OutlineJumpTarget {
  status: TodoStatus
  text: string
  depth: number
}

export interface OutlineTodoSummary {
  items: OutlineTodoItem[]
  todo: number
  inProgress: number
  done: number
  cancelled: number
  activeTotal: number
}

function cleanOutlineText(raw: string): string {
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
        const cleaned = cleanOutlineText(block.text)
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

export function extractDocumentTodos(
  allRems: Rem[],
  rootRemId: string,
): OutlineTodoSummary {
  const childrenByParent = buildSortedActiveChildrenMap(allRems)
  const items: OutlineTodoItem[] = []
  const visited = new Set<string>([rootRemId])

  let todo = 0
  let inProgress = 0
  let done = 0
  let cancelled = 0

  function walk(parentId: string, depth: number, ancestorIds: string[]) {
    const children = childrenByParent.get(parentId) ?? []
    for (const child of children) {
      if (child.type !== 'bullet' || visited.has(child.id)) continue
      visited.add(child.id)

      const block = parseBulletBlock(child.content)
      if (block.kind === 'todo') {
        const cleaned = cleanOutlineText(block.text)
        items.push({
          remId: child.id,
          status: block.status,
          text: cleaned || 'Untitled task',
          depth,
          ancestorIds: [...ancestorIds],
        })
        if (block.status === 'todo') todo += 1
        else if (block.status === 'in_progress') inProgress += 1
        else if (block.status === 'done') done += 1
        else cancelled += 1
      }

      walk(child.id, depth + 1, [...ancestorIds, child.id])
    }
  }

  walk(rootRemId, 0, [])
  return {
    items,
    todo,
    inProgress,
    done,
    cancelled,
    activeTotal: todo + inProgress + done,
  }
}
