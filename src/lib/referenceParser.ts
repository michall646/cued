import { newId } from '@/lib/tree'
import type { Rem, RemReference } from '@/types/domain'

const WIKILINK_REGEX = /\[\[([^\]]+)\]\]/g
const TAG_REGEX = /(?:^|\s)#([a-zA-Z0-9_-]+)/g

export interface ParsedWikiLink {
  targetId: string | null
  title: string
  alias: string | null
  raw: string
}

export function parseWikiLinkTarget(raw: string): ParsedWikiLink {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { targetId: null, title: '', alias: null, raw: trimmed }
  }

  if (trimmed.startsWith('rem:')) {
    const rest = trimmed.slice(4)
    const parts = rest.split('|')
    const targetId = parts[0]?.trim() || null
    const title = parts[1]?.trim() || ''
    const alias =
      parts.length >= 3 ? parts.slice(2).join('|').trim() || null : null
    return {
      targetId,
      title,
      alias,
      raw: trimmed,
    }
  }

  const pipeIdx = trimmed.indexOf('|')
  if (pipeIdx !== -1) {
    const title = trimmed.slice(0, pipeIdx).trim()
    const alias = trimmed.slice(pipeIdx + 1).trim() || null
    return {
      targetId: null,
      title,
      alias,
      raw: trimmed,
    }
  }

  return {
    targetId: null,
    title: trimmed,
    alias: null,
    raw: trimmed,
  }
}

export function formatWikiLinkRaw(spec: {
  targetId?: string | null
  title: string
  alias?: string | null
}): string {
  const targetId = spec.targetId?.trim() || null
  const cleanTitle = spec.title.replace(/[|\]]/g, '').trim()
  const cleanAlias = spec.alias?.replace(/[|\]]/g, '').trim() || null

  if (targetId) {
    const fallbackTitle = cleanTitle || 'Untitled'
    return cleanAlias
      ? `rem:${targetId}|${fallbackTitle}|${cleanAlias}`
      : `rem:${targetId}|${fallbackTitle}`
  }

  if (cleanAlias && cleanTitle) {
    return `${cleanTitle}|${cleanAlias}`
  }
  return cleanTitle
}

export function extractWikiLinks(content: string): ParsedWikiLink[] {
  const links: ParsedWikiLink[] = []
  const seen = new Set<string>()
  for (const match of content.matchAll(WIKILINK_REGEX)) {
    const parsed = parseWikiLinkTarget(match[1])
    if (!parsed.targetId && !parsed.title) continue
    if (seen.has(parsed.raw)) continue
    seen.add(parsed.raw)
    links.push(parsed)
  }
  return links
}

export function extractWikiLinkTitles(content: string): string[] {
  const titles: string[] = []
  for (const link of extractWikiLinks(content)) {
    const label = link.title || link.alias || ''
    if (label) titles.push(label)
  }
  return [...new Set(titles)]
}

export function extractTags(content: string): string[] {
  const tags: string[] = []
  for (const match of content.matchAll(TAG_REGEX)) {
    const tag = match[1].trim()
    if (tag) tags.push(tag)
  }
  return [...new Set(tags)]
}

function matchesAlias(rem: Rem, lowerQuery: string): boolean {
  if (!rem.aliases?.length) return false
  return rem.aliases.some((a) => a.trim().toLowerCase() === lowerQuery)
}

export function resolveRemByTitle(
  allRems: Rem[],
  rawTitle: string,
): Rem | null {
  const target = rawTitle.trim().toLowerCase()
  if (!target) return null

  const active = allRems.filter(
    (r) => r.deletedAt === null && r.type !== 'portal',
  )

  const docMatch = active.find(
    (r) => r.type === 'document' && r.content.trim().toLowerCase() === target,
  )
  if (docMatch) return docMatch

  const docAliasMatch = active.find(
    (r) => r.type === 'document' && matchesAlias(r, target),
  )
  if (docAliasMatch) return docAliasMatch

  const bulletMatch = active.find(
    (r) => r.type === 'bullet' && r.content.trim().toLowerCase() === target,
  )
  if (bulletMatch) return bulletMatch

  const bulletAliasMatch = active.find(
    (r) => r.type === 'bullet' && matchesAlias(r, target),
  )
  return bulletAliasMatch ?? null
}

export function resolveWikiLink(
  allRems: Rem[],
  linkOrRaw: ParsedWikiLink | string,
): Rem | null {
  const parsed =
    typeof linkOrRaw === 'string' ? parseWikiLinkTarget(linkOrRaw) : linkOrRaw

  if (parsed.targetId) {
    const byId = allRems.find(
      (r) =>
        r.id === parsed.targetId &&
        r.deletedAt === null &&
        r.type !== 'portal',
    )
    if (byId) return byId
  }

  if (parsed.title) {
    const byTitle = resolveRemByTitle(allRems, parsed.title)
    if (byTitle) return byTitle
  }

  if (parsed.alias) {
    return resolveRemByTitle(allRems, parsed.alias)
  }

  return null
}

export function getAllWikiLinksFromRem(rem: Rem): ParsedWikiLink[] {
  const out: ParsedWikiLink[] = []
  if (rem.content.includes('[[')) {
    out.push(...extractWikiLinks(rem.content))
  }
  if (rem.table) {
    for (const row of rem.table.rows) {
      if (row.label && row.label.includes('[[')) {
        out.push(...extractWikiLinks(row.label))
      }
      for (const col of rem.table.columns) {
        const val = row.cells[col.id]?.value ?? ''
        if (!val || !val.includes('[[')) continue
        out.push(...extractWikiLinks(val))
      }
    }
  }
  return out
}

export function findBacklinks(allRems: Rem[], targetRem: Rem): Rem[] {
  const targetTitle = targetRem.content.trim().toLowerCase()
  const targetAliases = new Set(
    (targetRem.aliases ?? [])
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean),
  )
  if (!targetTitle && targetAliases.size === 0 && !targetRem.id) return []

  return allRems.filter((r) => {
    if (r.deletedAt !== null || r.id === targetRem.id || r.type === 'portal') {
      return false
    }
    const links = getAllWikiLinksFromRem(r)
    return links.some((link) => {
      if (link.targetId) {
        if (link.targetId === targetRem.id) return true
      }
      const titleLower = link.title.toLowerCase()
      if (targetTitle && titleLower === targetTitle) return true
      if (titleLower && targetAliases.has(titleLower)) return true
      return false
    })
  })
}

export function resolveWikiLinksToPlainMarkdown(
  content: string,
  remById: Map<string, Rem>,
): string {
  if (!content.includes('[[')) return content
  return content.replace(WIKILINK_REGEX, (_full, inner: string) => {
    const parsed = parseWikiLinkTarget(inner)
    if (!parsed.targetId && !parsed.alias) {
      return `[[${inner}]]`
    }
    const target = parsed.targetId ? remById.get(parsed.targetId) : undefined
    const liveTitle =
      target && target.deletedAt === null
        ? target.content.trim() || parsed.title || 'Untitled'
        : parsed.title || 'Untitled'
    return parsed.alias
      ? `[[${liveTitle}|${parsed.alias}]]`
      : `[[${liveTitle}]]`
  })
}

export function buildRemReferences(
  allRems: Rem[],
  now = Date.now(),
): RemReference[] {
  const activeById = new Map<string, Rem>()
  const docByTitle = new Map<string, Rem>()
  const docByAlias = new Map<string, Rem>()
  const bulletByTitle = new Map<string, Rem>()
  const bulletByAlias = new Map<string, Rem>()

  for (const rem of allRems) {
    if (rem.deletedAt !== null || rem.type === 'portal') continue
    activeById.set(rem.id, rem)
    const key = rem.content.trim().toLowerCase()
    if (rem.type === 'document') {
      if (key && !docByTitle.has(key)) docByTitle.set(key, rem)
      for (const alias of rem.aliases ?? []) {
        const ak = alias.trim().toLowerCase()
        if (ak && !docByAlias.has(ak)) docByAlias.set(ak, rem)
      }
    } else if (rem.type === 'bullet') {
      if (key && !bulletByTitle.has(key)) bulletByTitle.set(key, rem)
      for (const alias of rem.aliases ?? []) {
        const ak = alias.trim().toLowerCase()
        if (ak && !bulletByAlias.has(ak)) bulletByAlias.set(ak, rem)
      }
    }
  }

  const refs: RemReference[] = []

  for (const rem of allRems) {
    if (rem.deletedAt !== null || rem.type === 'portal') continue
    if (!rem.content.includes('[[') && !rem.table) continue

    const links = getAllWikiLinksFromRem(rem)
    if (links.length === 0) continue

    const seenTargetIds = new Set<string>()
    for (const link of links) {
      let target: Rem | undefined
      if (link.targetId) {
        target = activeById.get(link.targetId)
      }
      if (!target && link.title) {
        const key = link.title.trim().toLowerCase()
        target =
          docByTitle.get(key) ??
          docByAlias.get(key) ??
          bulletByTitle.get(key) ??
          bulletByAlias.get(key)
      }
      if (!target || target.id === rem.id || seenTargetIds.has(target.id)) {
        continue
      }
      seenTargetIds.add(target.id)
      refs.push({
        id: newId(),
        sourceRemId: rem.id,
        targetRemId: target.id,
        createdAt: now,
      })
    }
  }

  return refs
}
