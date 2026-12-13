import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Folder,
  FileText,
  Globe,
  Link2,
  Lock,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { copyTextToClipboard } from '@/lib/exportWorkspace'
import { buildShareAppUrl } from '@/lib/hashRoute'
import { buildSharePayload } from '@/lib/share/bundle'
import {
  encodeInlineSharePayload,
  encryptSharePayload,
  INLINE_SHARE_MAX_ENCODED_LENGTH,
} from '@/lib/share/crypto'
import {
  isSameAsPrivateSyncRepo,
  loadGitHubShareConfig,
  publishEncryptedShareToGitHub,
  resolveEffectiveGitHubShareToken,
  saveGitHubShareConfig,
  testGitHubShareConnection,
  triggerBinaryDownload,
  validateExternalShareUrl,
} from '@/lib/share/githubShare'
import type { GitHubShareConfig, SharePayload } from '@/lib/share/types'
import { loadGitHubConfig } from '@/lib/sync/adapters/githubAdapter'
import { cn } from '@/lib/utils'
import type { Card, Rem } from '@/types/domain'

type ShareTab = 'inline' | 'github' | 'url'

interface ShareLinkModalProps {
  open: boolean
  rootRem: Rem
  allRems: Rem[]
  allCards: Card[]
  onClose: () => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function makeSlug(title: string, fallback: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback
  )
}

export function ShareLinkModal({
  open,
  rootRem,
  allRems,
  allCards,
  onClose,
}: ShareLinkModalProps) {
  if (!open) return null
  return (
    <ShareLinkModalContent
      key={rootRem.id}
      rootRem={rootRem}
      allRems={allRems}
      allCards={allCards}
      onClose={onClose}
    />
  )
}

function ShareLinkModalContent({
  rootRem,
  allRems,
  allCards,
  onClose,
}: Omit<ShareLinkModalProps, 'open'>) {
  const [tabOverride, setTabOverride] = useState<ShareTab | null>(null)
  const [packageState, setPackageState] = useState<{
    ready: boolean
    payload: SharePayload | null
    error: string | null
  }>({ ready: false, payload: null, error: null })

  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const syncConfig = useMemo(() => loadGitHubConfig(), [])
  const hasSyncToken = Boolean(syncConfig.token.trim())

  const [ghConfig, setGhConfig] = useState<GitHubShareConfig>(() => {
    const loaded = loadGitHubShareConfig()
    if (!loaded.owner && syncConfig.owner.trim()) {
      return { ...loaded, owner: syncConfig.owner.trim() }
    }
    return loaded
  })
  const [ghConfigExpanded, setGhConfigExpanded] = useState(() => {
    const loaded = loadGitHubShareConfig()
    return !loaded.owner || !loaded.repo
  })
  const [ghTesting, setGhTesting] = useState(false)
  const [ghTestInfo, setGhTestInfo] = useState<{
    fullName: string
    isPrivate: boolean
  } | null>(null)
  const [ghPublishing, setGhPublishing] = useState(false)
  const [ghError, setGhError] = useState<string | null>(null)
  const [ghSavedNotice, setGhSavedNotice] = useState<string | null>(null)
  const [ghShareUrl, setGhShareUrl] = useState<string | null>(null)

  const [hostedPackage, setHostedPackage] = useState<{
    keyBase64Url: string
    filename: string
    byteLength: number
  } | null>(null)
  const [hostedEncrypting, setHostedEncrypting] = useState(false)
  const [hostedUrlInput, setHostedUrlInput] = useState('')
  const [hostedError, setHostedError] = useState<string | null>(null)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    let cancelled = false

    void buildSharePayload({
      rootRem,
      allRems,
      allCards,
      includeMedia: true,
    })
      .then((built) => {
        if (cancelled) return
        setPackageState({ ready: true, payload: built, error: null })
      })
      .catch((err) => {
        if (cancelled) return
        setPackageState({
          ready: true,
          payload: null,
          error:
            err instanceof Error ? err.message : 'Could not package share data.',
        })
      })

    return () => {
      cancelled = true
    }
  }, [rootRem, allRems, allCards])

  const preparing = !packageState.ready
  const payload = packageState.payload
  const prepareError = packageState.error

  const inlineInfo = useMemo(() => {
    if (!payload) return null
    const encoded = encodeInlineSharePayload(payload)
    return {
      ...encoded,
      url: encoded.fitsLimit
        ? buildShareAppUrl({ transport: 'inline', data: encoded.encoded })
        : null,
    }
  }, [payload])

  const tab: ShareTab = useMemo(() => {
    if (tabOverride) return tabOverride
    if (inlineInfo && !inlineInfo.fitsLimit) {
      const saved = loadGitHubShareConfig()
      return saved.owner && saved.repo ? 'github' : 'url'
    }
    return 'inline'
  }, [tabOverride, inlineInfo])
  const setTab = setTabOverride

  const hostedShareLink = useMemo(() => {
    if (!hostedPackage || !hostedUrlInput.trim()) {
      return { url: null as string | null, error: null as string | null }
    }
    try {
      const validated = validateExternalShareUrl(hostedUrlInput)
      return {
        url: buildShareAppUrl({
          transport: 'url',
          url: validated.toString(),
          key: hostedPackage.keyBase64Url,
        }),
        error: null,
      }
    } catch (err) {
      return {
        url: null,
        error: err instanceof Error ? err.message : 'Invalid URL.',
      }
    }
  }, [hostedPackage, hostedUrlInput])

  const noteCount = payload?.rems.length ?? 0
  const cardCount = payload?.cards.length ?? 0
  const mediaCount = payload?.mediaAssets?.length ?? 0
  const effectiveGhToken = resolveEffectiveGitHubShareToken(ghConfig)
  const sameAsSyncRepo = isSameAsPrivateSyncRepo(ghConfig)

  async function handleCopy(text: string, key: string) {
    const ok = await copyTextToClipboard(text)
    if (ok) {
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur))
      }, 2200)
    }
  }

  async function handleTestGitHubRepo() {
    setGhTesting(true)
    setGhTestInfo(null)
    setGhError(null)
    setGhSavedNotice(null)
    try {
      const info = await testGitHubShareConnection(ghConfig)
      setGhTestInfo(info)
    } catch (err) {
      setGhError(
        err instanceof Error ? err.message : 'GitHub connection test failed.',
      )
    } finally {
      setGhTesting(false)
    }
  }

  function handleSaveGitHubConfig() {
    saveGitHubShareConfig(ghConfig)
    setGhError(null)
    setGhSavedNotice('Saved GitHub share repository settings.')
    if (ghConfig.owner.trim() && ghConfig.repo.trim()) {
      setGhConfigExpanded(false)
    }
  }

  async function handlePublishGitHub() {
    if (!payload) return
    setGhPublishing(true)
    setGhError(null)
    setGhSavedNotice(null)
    setGhShareUrl(null)
    try {
      saveGitHubShareConfig(ghConfig)
      const { bytes, keyBase64Url } = await encryptSharePayload(payload)
      const res = await publishEncryptedShareToGitHub({
        config: ghConfig,
        bytes,
      })
      const link = buildShareAppUrl({
        transport: 'github',
        owner: ghConfig.owner.trim(),
        repo: ghConfig.repo.trim(),
        branch: ghConfig.branch.trim() || 'main',
        directory: ghConfig.directory.trim() || 'shares',
        shareId: res.shareId,
        key: keyBase64Url,
      })
      setGhShareUrl(link)
      setGhConfigExpanded(false)
    } catch (err) {
      setGhError(
        err instanceof Error
          ? err.message
          : 'Failed to publish encrypted share to GitHub.',
      )
    } finally {
      setGhPublishing(false)
    }
  }

  async function handleDownloadEncryptedFile() {
    if (!payload) return
    setHostedEncrypting(true)
    setHostedError(null)
    try {
      const { bytes, keyBase64Url } = await encryptSharePayload(payload)
      const slug = makeSlug(
        payload.title,
        payload.rootType === 'folder' ? 'shared-folder' : 'shared-note',
      )
      const filename = `${slug}.ocshare`
      triggerBinaryDownload(filename, bytes)
      setHostedPackage({
        keyBase64Url,
        filename,
        byteLength: bytes.byteLength,
      })
    } catch (err) {
      setHostedError(
        err instanceof Error
          ? err.message
          : 'Failed to encrypt share package.',
      )
    } finally {
      setHostedEncrypting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share by link"
        className="w-full max-w-lg max-h-[90dvh] sm:max-h-[85dvh] rounded-t-2xl sm:rounded-xl border bg-popover text-popover-foreground shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {rootRem.type === 'folder' ? (
              <Folder className="size-4 shrink-0 text-muted-foreground" />
            ) : (
              <FileText className="size-4 shrink-0 text-muted-foreground" />
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold truncate">
                Share &ldquo;{rootRem.content.trim() || 'Untitled'}&rdquo;
              </h2>
              {!preparing && payload && (
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {noteCount} {noteCount === 1 ? 'item' : 'items'} · {cardCount}{' '}
                  {cardCount === 1 ? 'card' : 'cards'}
                  {mediaCount > 0
                    ? ` · ${mediaCount} ${mediaCount === 1 ? 'image' : 'images'}`
                    : ''}
                  {inlineInfo
                    ? ` · ${formatBytes(inlineInfo.compressedByteLength)} compressed`
                    : ''}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close share modal"
            onClick={onClose}
            className="rounded p-1.5 sm:p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-4">
          <div className="rounded-lg border bg-muted/35 px-3 py-2 flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0 text-primary mt-0.5" />
            <span>
              FSRS study progress, review history, and external private links are
              stripped before sharing.
            </span>
          </div>

          {preparing ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              Packaging notes and flashcards&hellip;
            </div>
          ) : prepareError ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
              {prepareError}
            </div>
          ) : (
            <>
              <div
                role="tablist"
                aria-label="Share method"
                className="grid grid-cols-3 gap-1 rounded-lg border bg-muted/50 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'inline'}
                  onClick={() => setTab('inline')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5',
                    tab === 'inline'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                  )}
                >
                  <Link2 className="size-3.5 shrink-0" />
                  <span>Quick Link</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'github'}
                  onClick={() => setTab('github')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5',
                    tab === 'github'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                  )}
                >
                  <Lock className="size-3.5 shrink-0" />
                  <span>GitHub (E2EE)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'url'}
                  onClick={() => setTab('url')}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5',
                    tab === 'url'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                  )}
                >
                  <Globe className="size-3.5 shrink-0" />
                  <span>Host Yourself</span>
                </button>
              </div>

              {tab === 'inline' && inlineInfo && (
                <div className="space-y-3">
                  {inlineInfo.fitsLimit && inlineInfo.url ? (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Zero setup required. The compressed note data is embedded
                        directly inside the URL <code>#</code> fragment and never
                        leaves the recipient&apos;s browser.
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          readOnly
                          aria-label="Inline share URL"
                          value={inlineInfo.url}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 rounded-md border border-input bg-muted/40 px-2.5 py-1.5 text-xs font-mono outline-none"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="gap-1.5 shrink-0"
                          onClick={() =>
                            void handleCopy(inlineInfo.url!, 'inline')
                          }
                        >
                          {copiedKey === 'inline' ? (
                            <Check className="size-3.5" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                          <span>
                            {copiedKey === 'inline' ? 'Copied' : 'Copy Link'}
                          </span>
                        </Button>
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Link payload: {inlineInfo.encodedLength.toLocaleString()}{' '}
                        / {INLINE_SHARE_MAX_ENCODED_LENGTH.toLocaleString()} chars
                      </p>
                    </>
                  ) : (
                    <div className="rounded-lg border bg-card/50 p-3.5 space-y-2.5 text-xs">
                      <div className="font-medium text-foreground">
                        Too large for an inline URL
                      </div>
                      <p className="text-muted-foreground">
                        This share encodes to{' '}
                        <span className="font-mono text-foreground">
                          {inlineInfo.encodedLength.toLocaleString()}
                        </span>{' '}
                        characters (inline limit is{' '}
                        {INLINE_SHARE_MAX_ENCODED_LENGTH.toLocaleString()}{' '}
                        characters
                        {mediaCount > 0
                          ? ' — embedded images exceed URL limits'
                          : ''}
                        ). Use encrypted BYOS hosting instead:
                      </p>
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5"
                          onClick={() => setTab('github')}
                        >
                          <Lock className="size-3.5" />
                          <span>Publish to GitHub (E2EE)</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5"
                          onClick={() => setTab('url')}
                        >
                          <Globe className="size-3.5" />
                          <span>Host .ocshare File</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'github' && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Encrypts with AES-256-GCM in your browser and uploads a{' '}
                    <code>.ocshare</code> file to your own public GitHub repo.
                    Recipients fetch via <code>raw.githubusercontent.com</code>{' '}
                    with no GitHub account needed.
                  </p>

                  {sameAsSyncRepo && (
                    <div className="rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 flex items-start gap-2 text-xs text-warning">
                      <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                      <span>
                        This matches your private GitHub sync repository. Use a
                        separate <strong>public</strong> repo (e.g.{' '}
                        <code>opencard-shares</code>) so recipients can read
                        shared links without making your sync vault public.
                      </span>
                    </div>
                  )}

                  {ghTestInfo?.isPrivate && (
                    <div className="rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 flex items-start gap-2 text-xs text-warning">
                      <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                      <span>
                        <code>{ghTestInfo.fullName}</code> is{' '}
                        <strong>Private</strong>. Recipients without repo access
                        will receive HTTP 404 when opening the link.
                      </span>
                    </div>
                  )}

                  <div className="rounded-lg border bg-card/50 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-medium truncate">
                        {ghConfig.owner && ghConfig.repo
                          ? `${ghConfig.owner}/${ghConfig.repo} (${ghConfig.branch || 'main'})`
                          : 'Configure Public Share Repo'}
                      </div>
                      <button
                        type="button"
                        onClick={() => setGhConfigExpanded((v) => !v)}
                        className="text-[11px] text-primary hover:underline cursor-pointer shrink-0"
                      >
                        {ghConfigExpanded ? 'Hide settings' : 'Edit repo'}
                      </button>
                    </div>

                    {ghConfigExpanded && (
                      <div className="space-y-2.5 pt-1 border-t">
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              Owner
                            </span>
                            <input
                              value={ghConfig.owner}
                              onChange={(e) =>
                                setGhConfig((p) => ({
                                  ...p,
                                  owner: e.target.value,
                                }))
                              }
                              placeholder="octocat"
                              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              Public Repository
                            </span>
                            <input
                              value={ghConfig.repo}
                              onChange={(e) =>
                                setGhConfig((p) => ({
                                  ...p,
                                  repo: e.target.value,
                                }))
                              }
                              placeholder="opencard-shares"
                              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              Branch
                            </span>
                            <input
                              value={ghConfig.branch}
                              onChange={(e) =>
                                setGhConfig((p) => ({
                                  ...p,
                                  branch: e.target.value,
                                }))
                              }
                              placeholder="main"
                              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              Folder
                            </span>
                            <input
                              value={ghConfig.directory}
                              onChange={(e) =>
                                setGhConfig((p) => ({
                                  ...p,
                                  directory: e.target.value,
                                }))
                              }
                              placeholder="shares"
                              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </label>
                        </div>

                        {hasSyncToken && (
                          <label className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ghConfig.reuseSyncToken}
                              onChange={(e) =>
                                setGhConfig((p) => ({
                                  ...p,
                                  reuseSyncToken: e.target.checked,
                                }))
                              }
                              className="rounded border-input"
                            />
                            <span>
                              Reuse GitHub Sync token (must include this public
                              repo)
                            </span>
                          </label>
                        )}

                        {(!ghConfig.reuseSyncToken || !hasSyncToken) && (
                          <label className="block space-y-1">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              Personal Access Token (Contents: Read &amp; Write)
                            </span>
                            <input
                              type="password"
                              value={ghConfig.token}
                              onChange={(e) =>
                                setGhConfig((p) => ({
                                  ...p,
                                  token: e.target.value,
                                }))
                              }
                              placeholder="github_pat_..."
                              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-mono outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </label>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <a
                            href="https://github.com/settings/personal-access-tokens/new"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                          >
                            <span>Create fine-grained token</span>
                            <ExternalLink className="size-3" />
                          </a>

                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              disabled={
                                ghTesting ||
                                !ghConfig.owner.trim() ||
                                !ghConfig.repo.trim() ||
                                !effectiveGhToken
                              }
                              onClick={() => void handleTestGitHubRepo()}
                            >
                              {ghTesting ? 'Testing…' : 'Test Repo'}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={handleSaveGitHubConfig}
                            >
                              Save Config
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {ghTestInfo && !ghTestInfo.isPrivate && (
                    <div className="flex items-center gap-1.5 text-xs text-success">
                      <CheckCircle2 className="size-3.5 shrink-0" />
                      <span>
                        Connected to {ghTestInfo.fullName} (Public)
                      </span>
                    </div>
                  )}

                  {ghSavedNotice && (
                    <div className="text-xs text-success">{ghSavedNotice}</div>
                  )}

                  {ghError && (
                    <div className="text-xs text-destructive">{ghError}</div>
                  )}

                  {ghShareUrl && (
                    <div className="rounded-lg border bg-card/50 p-3 space-y-2">
                      <div className="text-xs font-medium text-success flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5" />
                        <span>Encrypted share published</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          readOnly
                          aria-label="GitHub encrypted share URL"
                          value={ghShareUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 rounded-md border border-input bg-muted/40 px-2.5 py-1.5 text-xs font-mono outline-none"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="gap-1.5 shrink-0"
                          onClick={() => void handleCopy(ghShareUrl, 'github')}
                        >
                          {copiedKey === 'github' ? (
                            <Check className="size-3.5" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                          <span>
                            {copiedKey === 'github' ? 'Copied' : 'Copy Link'}
                          </span>
                        </Button>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        The decryption key stays only in the <code>#</code> URL
                        fragment. Public commit messages never include note
                        titles.
                      </p>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        ghPublishing ||
                        !ghConfig.owner.trim() ||
                        !ghConfig.repo.trim() ||
                        !effectiveGhToken
                      }
                      onClick={() => void handlePublishGitHub()}
                      className="gap-1.5"
                    >
                      <Upload className="size-3.5" />
                      <span>
                        {ghPublishing
                          ? 'Encrypting & Publishing…'
                          : 'Encrypt & Publish Link'}
                      </span>
                    </Button>
                  </div>
                </div>
              )}

              {tab === 'url' && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Download an AES-256-GCM encrypted <code>.ocshare</code>{' '}
                    file, upload it to any CORS-enabled HTTPS host (Cloudflare
                    R2, S3, Nextcloud, or self-hosted static server), and paste
                    its direct URL below to assemble the share link.
                  </p>

                  <div className="rounded-lg border bg-card/50 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-medium">
                        1. Encrypt &amp; download file
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={hostedEncrypting}
                        onClick={() => void handleDownloadEncryptedFile()}
                        className="gap-1.5 h-8 text-xs"
                      >
                        <Download className="size-3.5" />
                        <span>
                          {hostedEncrypting
                            ? 'Encrypting…'
                            : hostedPackage
                              ? 'Re-encrypt & Download'
                              : 'Encrypt & Download .ocshare'}
                        </span>
                      </Button>
                    </div>

                    {hostedPackage && (
                      <div className="text-[11px] text-success flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5 shrink-0" />
                        <span>
                          Downloaded <code>{hostedPackage.filename}</code> (
                          {formatBytes(hostedPackage.byteLength)}). Encryption
                          key is held in this dialog until you copy the link.
                        </span>
                      </div>
                    )}

                    {hostedError && (
                      <div className="text-xs text-destructive">
                        {hostedError}
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border bg-card/50 p-3 space-y-2.5">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium">
                        2. Direct HTTPS URL of the uploaded file
                      </span>
                      <input
                        type="url"
                        aria-label="Hosted .ocshare HTTPS URL"
                        value={hostedUrlInput}
                        onChange={(e) => setHostedUrlInput(e.target.value)}
                        placeholder="https://cdn.example.com/shares/biology.ocshare"
                        className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-mono outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </label>

                    {!hostedPackage && hostedUrlInput.trim() && (
                      <p className="text-[11px] text-muted-foreground">
                        Download the encrypted <code>.ocshare</code> file in
                        step 1 to generate the matching decryption key.
                      </p>
                    )}

                    {hostedPackage && hostedShareLink.error && (
                      <p className="text-xs text-destructive">
                        {hostedShareLink.error}
                      </p>
                    )}

                    {hostedShareLink.url && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          readOnly
                          aria-label="Hosted encrypted share URL"
                          value={hostedShareLink.url}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 rounded-md border border-input bg-muted/40 px-2.5 py-1.5 text-xs font-mono outline-none"
                        />
                        <Button
                          type="button"
                          size="sm"
                          className="gap-1.5 shrink-0"
                          onClick={() =>
                            void handleCopy(hostedShareLink.url!, 'url')
                          }
                        >
                          {copiedKey === 'url' ? (
                            <Check className="size-3.5" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                          <span>
                            {copiedKey === 'url' ? 'Copied' : 'Copy Share Link'}
                          </span>
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
