import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  Download,
  FileText,
  Folder,
  Globe,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Table2,
} from 'lucide-react'
import { RemCoverBanner } from '@/components/RemCoverBanner'
import { TodoStatusGlyph } from '@/components/editor/TodoStatusControls'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { parseBulletBlockWithOffset } from '@/lib/markdownParser'
import { parseMediaAssetId } from '@/lib/media'
import { importSharePayload } from '@/lib/share/bundle'
import {
  decodeInlineSharePayload,
  decryptSharePayload,
} from '@/lib/share/crypto'
import {
  buildGitHubRawShareUrl,
  fetchEncryptedShareBytes,
} from '@/lib/share/githubShare'
import type { ShareLinkTarget, SharePayload, ShareRem } from '@/lib/share/types'
import { compareOrderKeys } from '@/lib/tree'
import { cn } from '@/lib/utils'

interface ShareViewProps {
  target: ShareLinkTarget
  onImported: (rootRemId: string) => void
  onClose: () => void
}

type PreviewTab = 'notes' | 'cards'

interface OutlineRow {
  rem: ShareRem
  depth: number
}

function buildPreviewRows(payload: SharePayload): OutlineRow[] {
  const byId = new Map(payload.rems.map((r) => [r.id, r]))
  const childrenByParent = new Map<string, ShareRem[]>()

  for (const rem of payload.rems) {
    if (rem.id === payload.rootRemId) continue
    const parentId =
      rem.parentId && byId.has(rem.parentId) ? rem.parentId : payload.rootRemId
    const list = childrenByParent.get(parentId) ?? []
    list.push(rem)
    childrenByParent.set(parentId, list)
  }

  for (const [parentId, list] of childrenByParent.entries()) {
    childrenByParent.set(
      parentId,
      [...list].sort(
        (a, b) => compareOrderKeys(a.orderKey, b.orderKey) || a.id.localeCompare(b.id),
      ),
    )
  }

  const rows: OutlineRow[] = []
  const visited = new Set<string>()

  function walk(parentId: string, depth: number) {
    const children = childrenByParent.get(parentId) ?? []
    for (const child of children) {
      if (visited.has(child.id)) continue
      visited.add(child.id)
      rows.push({ rem: child, depth })
      walk(child.id, depth + 1)
    }
  }

  walk(payload.rootRemId, 0)
  return rows
}

function describeSource(target: ShareLinkTarget): {
  badge: string
  hostLabel: string | null
  encrypted: boolean
} {
  if (target.transport === 'inline') {
    return {
      badge: 'Self-contained link · Decoded locally',
      hostLabel: null,
      encrypted: false,
    }
  }
  if (target.transport === 'github') {
    return {
      badge: 'End-to-end encrypted · Decrypted locally',
      hostLabel: `GitHub (${target.owner}/${target.repo})`,
      encrypted: true,
    }
  }
  let host = target.url
  try {
    host = new URL(target.url).hostname
  } catch {
    // keep raw string
  }
  return {
    badge: 'End-to-end encrypted · Decrypted locally',
    hostLabel: host,
    encrypted: true,
  }
}

export function ShareView({ target, onImported, onClose }: ShareViewProps) {
  const [retryToken, setRetryToken] = useState(0)
  const loadKey = `${JSON.stringify(target)}:${retryToken}`
  const [loadState, setLoadState] = useState<{
    key: string
    payload: SharePayload | null
    error: string | null
  }>({ key: '', payload: null, error: null })
  const [previewTab, setPreviewTab] = useState<PreviewTab>('notes')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)

  const loadShare = useCallback(async () => {
    if (target.transport === 'inline') {
      return decodeInlineSharePayload(target.data)
    }
    const fetchUrl =
      target.transport === 'github'
        ? buildGitHubRawShareUrl(target)
        : target.url
    const bytes = await fetchEncryptedShareBytes(fetchUrl)
    return decryptSharePayload(bytes, target.key)
  }, [target])

  useEffect(() => {
    let cancelled = false

    void loadShare()
      .then((loaded) => {
        if (cancelled) return
        setLoadState({ key: loadKey, payload: loaded, error: null })
        setPreviewTab('notes')
        setImportError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setLoadState({
          key: loadKey,
          payload: null,
          error:
            err instanceof Error
              ? err.message
              : 'Could not open this shared link.',
        })
      })

    return () => {
      cancelled = true
    }
  }, [loadShare, loadKey])

  const loading = loadState.key !== loadKey
  const payload = loading ? null : loadState.payload
  const loadError = loading ? null : loadState.error

  const sourceInfo = useMemo(() => describeSource(target), [target])

  const outlineRows = useMemo(
    () => (payload ? buildPreviewRows(payload) : []),
    [payload],
  )

  const rootRem = useMemo(
    () => payload?.rems.find((r) => r.id === payload.rootRemId) ?? null,
    [payload],
  )

  const mediaDataUrlMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const asset of payload?.mediaAssets ?? []) {
      map.set(asset.id, `data:${asset.mimeType};base64,${asset.dataBase64}`)
    }
    return map
  }, [payload])

  const resolvePreviewImageUrl = useCallback(
    (src: string): string | null => {
      const mediaId = parseMediaAssetId(src)
      if (mediaId) {
        return mediaDataUrlMap.get(mediaId) ?? null
      }
      const lower = src.trim().toLowerCase()
      if (lower.startsWith('https://') || lower.startsWith('http://')) {
        return src.trim()
      }
      return null
    },
    [mediaDataUrlMap],
  )

  async function handleImport() {
    if (!payload || importing) return
    setImporting(true)
    setImportError(null)
    try {
      const res = await importSharePayload(payload)
      onImported(res.rootRemId)
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Failed to import shared content into your workspace.',
      )
      setImporting(false)
    }
  }

  return (
    <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6 sm:py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        {loading ? (
          <div className="rounded-xl border bg-card/50 p-8 sm:p-10 text-center space-y-3">
            <Loader2 className="size-6 animate-spin mx-auto text-primary" />
            <div className="text-sm font-medium">
              {target.transport === 'inline'
                ? 'Decoding share link…'
                : 'Fetching & decrypting in browser…'}
            </div>
            <p className="text-xs text-muted-foreground">
              {sourceInfo.hostLabel
                ? `Downloading ciphertext from ${sourceInfo.hostLabel}`
                : 'Decompressing share payload locally'}
            </p>
          </div>
        ) : loadError || !payload ? (
          <div className="rounded-xl border border-destructive/40 bg-card/60 p-6 sm:p-8 space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="size-5 shrink-0 text-destructive mt-0.5" />
              <div className="space-y-1">
                <h1 className="text-base font-semibold">
                  Could not open shared link
                </h1>
                <p className="text-xs text-muted-foreground">
                  {loadError || 'The shared payload is unavailable.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {target.transport !== 'inline' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setRetryToken((n) => n + 1)}
                >
                  <RefreshCw className="size-3.5" />
                  <span>Retry</span>
                </Button>
              )}
              <Button type="button" size="sm" onClick={onClose}>
                Back to workspace
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-xl border bg-card/60 overflow-hidden">
              {rootRem?.cover && (
                <RemCoverBanner
                  cover={rootRem.cover}
                  iconColor={rootRem.iconColor}
                  readOnly
                  resolveImageUrl={resolvePreviewImageUrl}
                  className="h-32 sm:h-44"
                />
              )}
              <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-medium text-primary">
                  {sourceInfo.encrypted ? (
                    <Lock className="size-3" />
                  ) : (
                    <ShieldCheck className="size-3" />
                  )}
                  <span>{sourceInfo.badge}</span>
                </span>
                {sourceInfo.hostLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-2.5 py-0.5 text-muted-foreground">
                    <Globe className="size-3" />
                    <span>{sourceInfo.hostLabel}</span>
                  </span>
                )}
              </div>

              <div className="flex items-start gap-3">
                <div className="rounded-lg border bg-background p-2.5 shrink-0">
                  {payload.rootType === 'folder' ? (
                    <Folder className="size-5 text-primary" />
                  ) : (
                    <FileText className="size-5 text-primary" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h1 className="text-xl sm:text-2xl font-semibold tracking-tight break-words">
                    {payload.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    <span>
                      {payload.rems.length}{' '}
                      {payload.rems.length === 1 ? 'item' : 'items'}
                    </span>
                    <span>·</span>
                    <span>
                      {payload.cards.length}{' '}
                      {payload.cards.length === 1 ? 'flashcard' : 'flashcards'}
                    </span>
                    {(payload.mediaAssets?.length ?? 0) > 0 && (
                      <>
                        <span>·</span>
                        <span>
                          {payload.mediaAssets!.length}{' '}
                          {payload.mediaAssets!.length === 1
                            ? 'image'
                            : 'images'}
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span>
                      Shared {new Date(payload.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>

              {importError && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {importError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleImport()}
                  className="gap-2"
                >
                  <Download className="size-4" />
                  <span>
                    {importing
                      ? 'Importing into workspace…'
                      : 'Import into my workspace'}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={importing}
                  onClick={onClose}
                >
                  Cancel
                </Button>
              </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Tabs value={previewTab} onValueChange={setPreviewTab}>
                  <TabsList
                    aria-label="Share preview tabs"
                    className="inline-flex"
                  >
                    <TabsTrigger value="notes" className="px-3 py-1">
                      <BookOpen className="size-3.5" />
                      <span>Notes ({outlineRows.length})</span>
                    </TabsTrigger>
                    <TabsTrigger value="cards" className="px-3 py-1">
                      <Link2 className="size-3.5" />
                      <span>Flashcards ({payload.cards.length})</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <span className="text-[11px] text-muted-foreground">
                  Read-only preview
                </span>
              </div>

              {previewTab === 'notes' ? (
                <div className="rounded-xl border bg-card/40 p-4 sm:p-5 space-y-2">
                  {outlineRows.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      No nested notes inside this{' '}
                      {payload.rootType === 'folder' ? 'folder' : 'document'}.
                    </p>
                  ) : (
                    outlineRows.map(({ rem, depth }) => {
                      const { block } = parseBulletBlockWithOffset(
                        rem.content || '',
                      )
                      const imageUrl =
                        block.kind === 'image'
                          ? resolvePreviewImageUrl(block.src)
                          : rem.occlusion?.imageSrc
                            ? resolvePreviewImageUrl(rem.occlusion.imageSrc)
                            : null

                      return (
                        <div
                          key={rem.id}
                          style={{ paddingLeft: `${Math.min(depth, 8) * 18}px` }}
                          className="flex items-start gap-2 text-sm leading-relaxed"
                        >
                          {rem.type === 'folder' ? (
                            <Folder className="size-4 text-muted-foreground shrink-0 mt-1" />
                          ) : rem.type === 'document' ? (
                            <FileText className="size-4 text-primary shrink-0 mt-1" />
                          ) : rem.table ? (
                            <Table2 className="size-4 text-muted-foreground shrink-0 mt-1" />
                          ) : block.kind === 'todo' ? (
                            <span className="mt-0.5 shrink-0">
                              <TodoStatusGlyph status={block.status} size="sm" />
                            </span>
                          ) : (
                            <span className="mt-2 size-1.5 rounded-full bg-muted-foreground/60 shrink-0" />
                          )}

                          <div className="min-w-0 flex-1 space-y-1.5">
                            {rem.type === 'folder' || rem.type === 'document' ? (
                              <div className="font-medium">
                                {rem.content || 'Untitled'}
                              </div>
                            ) : rem.table ? (
                              <div className="text-xs text-muted-foreground">
                                Table: {rem.table.title || 'Untitled Table'} (
                                {rem.table.rows.length} rows ×{' '}
                                {rem.table.columns.length} columns)
                              </div>
                            ) : block.kind === 'image' ? (
                              imageUrl ? (
                                <img
                                  src={imageUrl}
                                  alt={block.alt || 'Shared image'}
                                  className="max-h-64 rounded-lg border object-contain"
                                />
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  [Image: {block.alt || block.src}]
                                </span>
                              )
                            ) : (
                              <div
                                className={cn(
                                  'break-words whitespace-pre-wrap',
                                  block.kind === 'h1' && 'text-lg font-semibold',
                                  block.kind === 'h2' && 'text-base font-semibold',
                                  block.kind === 'h3' && 'text-sm font-semibold',
                                  block.kind === 'code' &&
                                    'font-mono text-xs rounded bg-muted p-2',
                                  block.kind === 'todo' &&
                                    block.status === 'done' &&
                                    'line-through text-muted-foreground',
                                  block.kind === 'todo' &&
                                    block.status === 'cancelled' &&
                                    'line-through text-muted-foreground/70 decoration-muted-foreground/50',
                                )}
                              >
                                {block.kind === 'todo' ? block.text : rem.content}
                              </div>
                            )}

                            {block.kind !== 'image' && imageUrl && (
                              <img
                                src={imageUrl}
                                alt="Occlusion image"
                                className="max-h-56 rounded-lg border object-contain"
                              />
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              ) : (
                <div className="rounded-xl border divide-y bg-card/40 overflow-hidden">
                  {payload.cards.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-8 text-center">
                      No flashcards in this share.
                    </p>
                  ) : (
                    payload.cards.map((card) => (
                      <div key={card.id} className="p-3.5 space-y-1.5">
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="rounded border px-1.5 py-0.5 uppercase tracking-wide font-medium">
                            {card.cardType.replace('_', ' ')}
                          </span>
                          {card.direction !== 'forward' && (
                            <span>{card.direction}</span>
                          )}
                        </div>
                        <div className="text-sm font-medium break-words whitespace-pre-wrap">
                          {card.prompt || '(No prompt text)'}
                        </div>
                        {card.answer && (
                          <div className="text-xs text-muted-foreground break-words whitespace-pre-wrap">
                            {card.answer}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
