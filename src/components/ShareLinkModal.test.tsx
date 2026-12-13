// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true

const mocks = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn(async (_text: string) => true),
  exportReferencedMediaAssets: vi.fn(async (..._args: unknown[]) => []),
  publishEncryptedShareToGitHub: vi.fn(),
  triggerBinaryDownload: vi.fn(),
}))

vi.mock('@/lib/exportWorkspace', () => ({
  copyTextToClipboard: (text: string) => mocks.copyTextToClipboard(text),
}))

vi.mock('@/db/mediaRepository', () => ({
  exportReferencedMediaAssets: (...args: unknown[]) =>
    mocks.exportReferencedMediaAssets(...args),
  importSerializedMediaAssets: vi.fn(async () => 0),
}))

vi.mock('@/lib/share/githubShare', async () => {
  const actual = await vi.importActual<typeof import('@/lib/share/githubShare')>(
    '@/lib/share/githubShare',
  )
  return {
    ...actual,
    publishEncryptedShareToGitHub: (...args: unknown[]) =>
      mocks.publishEncryptedShareToGitHub(...args),
    triggerBinaryDownload: (...args: unknown[]) =>
      mocks.triggerBinaryDownload(...args),
  }
})

import { ShareLinkModal } from '@/components/ShareLinkModal'
import { saveGitHubShareConfig } from '@/lib/share/githubShare'
import type { Card, Rem } from '@/types/domain'

function makeRem(overrides: Partial<Rem> & Pick<Rem, 'id' | 'type' | 'content'>): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 1,
    updatedHlc: '0001-a',
    deletedAt: null,
    ...overrides,
  }
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

describe('ShareLinkModal', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.clear()
    mocks.copyTextToClipboard.mockClear()
    mocks.exportReferencedMediaAssets.mockReset()
    mocks.exportReferencedMediaAssets.mockResolvedValue([])
    mocks.publishEncryptedShareToGitHub.mockReset()
    mocks.triggerBinaryDownload.mockReset()

    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
  })

  it('generates and copies an inline share link, publishes encrypted GitHub link, and assembles BYOS URL link', async () => {
    saveGitHubShareConfig({
      owner: 'alice',
      repo: 'opencard-shares',
      branch: 'main',
      directory: 'shares',
      token: 'ghp_share_test',
      reuseSyncToken: false,
    })

    mocks.publishEncryptedShareToGitHub.mockResolvedValue({
      shareId: 'share123',
      filePath: 'shares/share123.ocshare',
      rawUrl:
        'https://raw.githubusercontent.com/alice/opencard-shares/main/shares/share123.ocshare',
    })

    const doc = makeRem({ id: 'doc1', type: 'document', content: 'Neurobiology' })
    const bullet = makeRem({
      id: 'b1',
      parentId: 'doc1',
      type: 'bullet',
      content: 'Synapse :: Junction between neurons',
    })
    const card: Card = {
      id: 'c1',
      remId: 'b1',
      cardType: 'basic',
      direction: 'forward',
      clozeIndex: null,
      prompt: 'Synapse',
      answer: 'Junction between neurons',
      fsrsState: 'new',
      stability: 0,
      difficulty: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      dueAt: 0,
      lastReviewedAt: null,
      suspended: false,
      updatedHlc: '0001-a',
      deletedAt: null,
    }

    const root = createRoot(container)
    await act(async () => {
      root.render(
        <ShareLinkModal
          open
          rootRem={doc}
          allRems={[doc, bullet]}
          allCards={[card]}
          onClose={() => undefined}
        />,
      )
    })
    await flush()

    // 1. Inline tab
    const inlineInput = container.querySelector(
      'input[aria-label="Inline share URL"]',
    ) as HTMLInputElement
    expect(inlineInput).not.toBeNull()
    expect(inlineInput.value).toContain('#/share/inline/')

    const copyInlineBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Copy Link'),
    )!
    await act(async () => {
      copyInlineBtn.click()
    })
    expect(mocks.copyTextToClipboard).toHaveBeenCalledWith(inlineInput.value)

    // 2. GitHub E2EE tab
    const ghTab = Array.from(container.querySelectorAll('[role="tab"]')).find((b) =>
      b.textContent?.includes('GitHub (E2EE)'),
    ) as HTMLButtonElement
    await act(async () => {
      ghTab.click()
    })

    const publishBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Encrypt & Publish Link'),
    ) as HTMLButtonElement
    await act(async () => {
      publishBtn.click()
    })
    await flush()

    expect(mocks.publishEncryptedShareToGitHub).toHaveBeenCalledTimes(1)
    const ghInput = container.querySelector(
      'input[aria-label="GitHub encrypted share URL"]',
    ) as HTMLInputElement
    expect(ghInput).not.toBeNull()
    expect(ghInput.value).toContain('#/share/gh/alice/opencard-shares/share123?k=')

    // 3. Host Yourself tab
    const urlTab = Array.from(container.querySelectorAll('[role="tab"]')).find((b) =>
      b.textContent?.includes('Host Yourself'),
    ) as HTMLButtonElement
    await act(async () => {
      urlTab.click()
    })

    const downloadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Encrypt & Download .ocshare'),
    ) as HTMLButtonElement
    await act(async () => {
      downloadBtn.click()
    })
    await flush()
    expect(mocks.triggerBinaryDownload).toHaveBeenCalledTimes(1)
    expect(mocks.triggerBinaryDownload.mock.calls[0]?.[0]).toBe(
      'neurobiology.ocshare',
    )

    const hostedUrlInput = container.querySelector(
      'input[aria-label="Hosted .ocshare HTTPS URL"]',
    ) as HTMLInputElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set
      setter?.call(hostedUrlInput, 'https://cdn.example.com/neurobiology.ocshare')
      hostedUrlInput.dispatchEvent(new Event('input', { bubbles: true }))
    })

    const finalUrlInput = container.querySelector(
      'input[aria-label="Hosted encrypted share URL"]',
    ) as HTMLInputElement
    expect(finalUrlInput).not.toBeNull()
    expect(finalUrlInput.value).toContain(
      '#/share/url?u=https%3A%2F%2Fcdn.example.com%2Fneurobiology.ocshare&k=',
    )

    await act(async () => {
      root.unmount()
    })
  })
})
