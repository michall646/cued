// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildGitHubRawShareUrl,
  fetchEncryptedShareBytes,
  isSameAsPrivateSyncRepo,
  loadGitHubShareConfig,
  publishEncryptedShareToGitHub,
  resolveEffectiveGitHubShareToken,
  saveGitHubShareConfig,
  testGitHubShareConnection,
} from '@/lib/share/githubShare'
import { saveGitHubConfig } from '@/lib/sync/adapters/githubAdapter'

describe('githubShare', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('persists config, reuses sync token when enabled, and detects private sync repo overlap', () => {
    saveGitHubConfig({
      owner: 'Alice',
      repo: 'opencard-notes',
      branch: 'main',
      path: 'opencard-sync.json',
      token: 'ghp_sync_secret',
    })

    saveGitHubShareConfig({
      owner: 'alice',
      repo: 'opencard-notes',
      branch: 'main',
      directory: '/shares/',
      token: '',
      reuseSyncToken: true,
    })

    const loaded = loadGitHubShareConfig()
    expect(loaded.directory).toBe('shares')
    expect(resolveEffectiveGitHubShareToken(loaded)).toBe('ghp_sync_secret')
    expect(isSameAsPrivateSyncRepo(loaded)).toBe(true)

    saveGitHubShareConfig({
      ...loaded,
      repo: 'opencard-shares',
      reuseSyncToken: false,
      token: 'ghp_share_only',
    })
    const updated = loadGitHubShareConfig()
    expect(resolveEffectiveGitHubShareToken(updated)).toBe('ghp_share_only')
    expect(isSameAsPrivateSyncRepo(updated)).toBe(false)
  })

  it('tests repo visibility and publishes encrypted bytes with privacy-safe commit message', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ full_name: 'alice/opencard-shares', private: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const cfg = {
      owner: 'alice',
      repo: 'opencard-shares',
      branch: 'main',
      directory: 'shares',
      token: 'ghp_share_pat',
      reuseSyncToken: false,
    }

    const info = await testGitHubShareConnection(cfg)
    expect(info).toEqual({ fullName: 'alice/opencard-shares', isPrivate: false })

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: { sha: 'blob1' } }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const bytes = new Uint8Array([0x4f, 0x43, 0x53, 0x48, 0x01, 0xaa])
    const published = await publishEncryptedShareToGitHub({ config: cfg, bytes })

    expect(published.filePath).toBe(`shares/${published.shareId}.ocshare`)
    expect(published.rawUrl).toBe(
      buildGitHubRawShareUrl({
        owner: 'alice',
        repo: 'opencard-shares',
        branch: 'main',
        directory: 'shares',
        shareId: published.shareId,
      }),
    )

    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit]
    const body = JSON.parse(String(init.body)) as { message: string; content: string }
    expect(body.message).toBe(
      `chore(share): publish encrypted openCard share ${published.shareId}`,
    )
    expect(body.content).toBe('T0NTSAGq')
  })

  it('validates HTTPS URLs and handles 404 or oversized downloads cleanly', async () => {
    await expect(
      fetchEncryptedShareBytes('http://example.com/share.ocshare'),
    ).rejects.toThrow('https://')

    fetchMock.mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
    await expect(
      fetchEncryptedShareBytes('https://raw.githubusercontent.com/a/b/main/shares/x.ocshare'),
    ).rejects.toThrow('HTTP 404')

    fetchMock.mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'Content-Length': '99999999' },
      }),
    )
    await expect(
      fetchEncryptedShareBytes('https://cdn.example.com/big.ocshare', 1024),
    ).rejects.toThrow('maximum supported size')

    fetchMock.mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), { status: 200 }),
    )
    const okBytes = await fetchEncryptedShareBytes('https://cdn.example.com/ok.ocshare')
    expect(Array.from(okBytes)).toEqual([1, 2, 3])
  })
})
