// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true

const mocks = vi.hoisted(() => ({
  importSharePayload: vi.fn(),
  fetchEncryptedShareBytes: vi.fn(),
}))

vi.mock('@/lib/share/bundle', async () => {
  const actual = await vi.importActual<typeof import('@/lib/share/bundle')>(
    '@/lib/share/bundle',
  )
  return {
    ...actual,
    importSharePayload: (...args: unknown[]) => mocks.importSharePayload(...args),
  }
})

vi.mock('@/lib/share/githubShare', async () => {
  const actual = await vi.importActual<typeof import('@/lib/share/githubShare')>(
    '@/lib/share/githubShare',
  )
  return {
    ...actual,
    fetchEncryptedShareBytes: (...args: unknown[]) =>
      mocks.fetchEncryptedShareBytes(...args),
  }
})

import { ShareView } from '@/components/ShareView'
import { encryptSharePayload } from '@/lib/share/crypto'
import type { SharePayload } from '@/lib/share/types'

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

describe('ShareView', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    mocks.importSharePayload.mockReset()
    mocks.fetchEncryptedShareBytes.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
  })

  it('fetches, decrypts, previews, and imports an encrypted GitHub share link', async () => {
    const payload: SharePayload = {
      app: 'openCard',
      kind: 'share',
      version: 1,
      createdAt: 1_700_000_000_000,
      rootRemId: 'doc-1',
      rootType: 'document',
      title: 'Organic Chemistry',
      rems: [
        {
          id: 'doc-1',
          parentId: null,
          orderKey: 'a0',
          type: 'document',
          content: 'Organic Chemistry',
          portalTargetId: null,
          collapsed: false,
          tags: [],
        },
        {
          id: 'b-1',
          parentId: 'doc-1',
          orderKey: 'a0',
          type: 'bullet',
          content: 'Alkane :: Saturated hydrocarbon',
          portalTargetId: null,
          collapsed: false,
          tags: [],
        },
      ],
      cards: [
        {
          id: 'c-1',
          remId: 'b-1',
          cardType: 'basic',
          direction: 'forward',
          clozeIndex: null,
          prompt: 'Alkane',
          answer: 'Saturated hydrocarbon',
        },
      ],
    }

    const encrypted = await encryptSharePayload(payload)
    mocks.fetchEncryptedShareBytes.mockResolvedValue(encrypted.bytes)
    mocks.importSharePayload.mockResolvedValue({
      rootRemId: 'imported-doc-99',
      title: 'Organic Chemistry',
      remCount: 2,
      cardCount: 1,
      mediaCount: 0,
    })

    const onImported = vi.fn()
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <ShareView
          target={{
            transport: 'github',
            owner: 'alice',
            repo: 'opencard-shares',
            branch: 'main',
            directory: 'shares',
            shareId: 's1',
            key: encrypted.keyBase64Url,
          }}
          onImported={onImported}
          onClose={() => undefined}
        />,
      )
    })
    await flush()
    await flush()

    expect(mocks.fetchEncryptedShareBytes).toHaveBeenCalledWith(
      'https://raw.githubusercontent.com/alice/opencard-shares/main/shares/s1.ocshare',
    )
    expect(container.textContent).toContain('Organic Chemistry')
    expect(container.textContent).toContain('End-to-end encrypted')
    expect(container.textContent).toContain('Alkane :: Saturated hydrocarbon')

    const cardsTab = Array.from(container.querySelectorAll('[role="tab"]')).find(
      (b) => b.textContent?.includes('Flashcards (1)'),
    ) as HTMLButtonElement
    await act(async () => {
      cardsTab.click()
    })
    expect(container.textContent).toContain('Saturated hydrocarbon')

    const importBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Import into my workspace'),
    ) as HTMLButtonElement
    await act(async () => {
      importBtn.click()
    })
    await flush()

    expect(mocks.importSharePayload).toHaveBeenCalledTimes(1)
    expect(onImported).toHaveBeenCalledWith('imported-doc-99')

    await act(async () => {
      root.unmount()
    })
  })
})
