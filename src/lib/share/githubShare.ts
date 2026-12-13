import { bytesToBase64, bytesToBase64Url } from '@/lib/share/crypto'
import type { GitHubShareConfig } from '@/lib/share/types'
import { safeLocalStorageGet, safeLocalStorageSet } from '@/lib/storageHealth'
import {
  loadGitHubConfig,
  resolveGitHubCommitAuthor,
} from '@/lib/sync/adapters/githubAdapter'

const SHARE_GITHUB_STORAGE_KEY = 'opencard-share-github-v1'
export const DEFAULT_SHARE_MAX_BYTES = 25 * 1024 * 1024

export function createDefaultGitHubShareConfig(): GitHubShareConfig {
  return {
    owner: '',
    repo: '',
    branch: 'main',
    directory: 'shares',
    token: '',
    reuseSyncToken: true,
  }
}

export function normalizeShareDirectory(directory: string): string {
  const clean = directory.trim().replace(/^\/+|\/+$/g, '')
  return clean || 'shares'
}

export function loadGitHubShareConfig(): GitHubShareConfig {
  const fallback = createDefaultGitHubShareConfig()
  try {
    const raw = safeLocalStorageGet(SHARE_GITHUB_STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<GitHubShareConfig>
    return {
      owner: typeof parsed.owner === 'string' ? parsed.owner.trim() : '',
      repo: typeof parsed.repo === 'string' ? parsed.repo.trim() : '',
      branch:
        typeof parsed.branch === 'string' && parsed.branch.trim()
          ? parsed.branch.trim()
          : 'main',
      directory:
        typeof parsed.directory === 'string'
          ? normalizeShareDirectory(parsed.directory)
          : 'shares',
      token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
      reuseSyncToken:
        typeof parsed.reuseSyncToken === 'boolean'
          ? parsed.reuseSyncToken
          : true,
    }
  } catch {
    return fallback
  }
}

export function saveGitHubShareConfig(config: GitHubShareConfig): void {
  const normalized: GitHubShareConfig = {
    owner: config.owner.trim(),
    repo: config.repo.trim(),
    branch: config.branch.trim() || 'main',
    directory: normalizeShareDirectory(config.directory),
    token: config.token.trim(),
    reuseSyncToken: Boolean(config.reuseSyncToken),
  }
  safeLocalStorageSet(SHARE_GITHUB_STORAGE_KEY, JSON.stringify(normalized), {
    reportQuota: true,
    context: 'sync',
  })
}

export function resolveEffectiveGitHubShareToken(
  cfg: GitHubShareConfig,
): string {
  const ownToken = cfg.token.trim()
  if (ownToken) return ownToken
  if (cfg.reuseSyncToken) {
    return loadGitHubConfig().token.trim()
  }
  return ''
}

export function isSameAsPrivateSyncRepo(cfg: GitHubShareConfig): boolean {
  const syncCfg = loadGitHubConfig()
  const ownerA = cfg.owner.trim().toLowerCase()
  const repoA = cfg.repo.trim().toLowerCase()
  const ownerB = syncCfg.owner.trim().toLowerCase()
  const repoB = syncCfg.repo.trim().toLowerCase()
  return Boolean(ownerA && repoA && ownerA === ownerB && repoA === repoB)
}

function encodeRepoPath(filePath: string): string {
  return filePath.split('/').map(encodeURIComponent).join('/')
}

export async function testGitHubShareConnection(
  cfg: GitHubShareConfig,
): Promise<{ fullName: string; isPrivate: boolean }> {
  const owner = cfg.owner.trim()
  const repo = cfg.repo.trim()
  const token = resolveEffectiveGitHubShareToken(cfg)
  if (!owner || !repo || !token) {
    throw new Error('Owner, repository name, and GitHub token are required.')
  }

  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
      },
    },
  )

  if (!res.ok) {
    const msg =
      res.status === 401
        ? 'Invalid or expired GitHub token.'
        : res.status === 404
          ? 'Repository not found (or token lacks access).'
          : `GitHub returned HTTP ${res.status}.`
    throw new Error(msg)
  }

  const data = (await res.json()) as { full_name: string; private: boolean }
  return { fullName: data.full_name, isPrivate: data.private }
}

export function generateShareId(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Crypto random generator is unavailable in this browser.')
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(12))
  return bytesToBase64Url(bytes)
}

export function buildGitHubRawShareUrl(params: {
  owner: string
  repo: string
  branch: string
  directory: string
  shareId: string
}): string {
  const dir = normalizeShareDirectory(params.directory)
  return `https://raw.githubusercontent.com/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/${encodeURIComponent(params.branch || 'main')}/${encodeRepoPath(dir)}/${encodeURIComponent(params.shareId)}.ocshare`
}

export async function publishEncryptedShareToGitHub(params: {
  config: GitHubShareConfig
  bytes: Uint8Array
}): Promise<{ shareId: string; filePath: string; rawUrl: string }> {
  const owner = params.config.owner.trim()
  const repo = params.config.repo.trim()
  const branch = params.config.branch.trim() || 'main'
  const directory = normalizeShareDirectory(params.config.directory)
  const token = resolveEffectiveGitHubShareToken(params.config)

  if (!owner || !repo) {
    throw new Error('GitHub owner and public repository name are required.')
  }
  if (!token) {
    throw new Error(
      'GitHub Personal Access Token is required to publish an encrypted share.',
    )
  }

  const shareId = generateShareId()
  const filePath = `${directory}/${shareId}.ocshare`
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodeRepoPath(filePath)}`

  // Commit message intentionally omits note/folder titles to preserve zero-knowledge privacy on public repos.
  const body: Record<string, unknown> = {
    message: `chore(share): publish encrypted openCard share ${shareId}`,
    content: bytesToBase64(params.bytes),
    branch,
  }

  const author = resolveGitHubCommitAuthor(loadGitHubConfig())
  if (author) {
    body.author = author
  }

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const msg =
      res.status === 401 || res.status === 403
        ? 'GitHub rejected the token. Ensure Contents: Read & Write is granted for this repository.'
        : res.status === 404
          ? 'Share repository or branch not found. Verify the repo exists and has an initial commit/branch.'
          : `GitHub upload failed (HTTP ${res.status}).`
    throw new Error(msg)
  }

  return {
    shareId,
    filePath,
    rawUrl: buildGitHubRawShareUrl({
      owner,
      repo,
      branch,
      directory,
      shareId,
    }),
  }
}

export function validateExternalShareUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    throw new Error('Enter a share file URL.')
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Invalid share file URL.')
  }

  const isLocalDevHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')

  if (parsed.protocol !== 'https:' && !isLocalDevHttp) {
    throw new Error('Share file URL must use https://.')
  }

  return parsed
}

export async function fetchEncryptedShareBytes(
  url: string,
  maxBytes = DEFAULT_SHARE_MAX_BYTES,
): Promise<Uint8Array> {
  const validated = validateExternalShareUrl(url)

  let res: Response
  try {
    res = await fetch(validated.toString())
  } catch {
    throw new Error(
      'Network or CORS error fetching share file. Ensure the host is reachable and allows browser CORS requests.',
    )
  }

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        'Shared file not found (HTTP 404). If hosted on GitHub, ensure the share repository is public.',
      )
    }
    throw new Error(`Failed to fetch shared file (HTTP ${res.status}).`)
  }

  const contentLengthHeader = res.headers.get('Content-Length')
  if (contentLengthHeader) {
    const declaredSize = Number.parseInt(contentLengthHeader, 10)
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      throw new Error('Shared file exceeds the maximum supported size (25 MB).')
    }
  }

  const buffer = await res.arrayBuffer()
  if (buffer.byteLength > maxBytes) {
    throw new Error('Shared file exceeds the maximum supported size (25 MB).')
  }

  return new Uint8Array(buffer)
}

export function triggerBinaryDownload(
  filename: string,
  bytes: Uint8Array,
  mimeType = 'application/octet-stream',
): void {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy.buffer], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
