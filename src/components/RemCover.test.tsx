// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAppSettings } from '@/lib/settingsStore'
import type { MediaAsset, Rem } from '@/types/domain'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const saveImageFileMock = vi.fn<
  (file: File | Blob, opts?: unknown) => Promise<MediaAsset>
>()

vi.mock('@/db/mediaRepository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/mediaRepository')>()
  return {
    ...actual,
    saveImageFile: (file: File | Blob, opts?: unknown) =>
      saveImageFileMock(file, opts),
  }
})

vi.mock('@/components/editor/NotionDocumentEditor', () => ({
  NotionDocumentEditor: () => <div data-testid="mock-notion-editor" />,
}))

vi.mock('@/lib/ai/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/config')>()
  return {
    ...actual,
    useIsAiConfigured: () => false,
    useAiConfig: () => actual.DEFAULT_AI_CONFIG,
  }
})

const { RemCoverBanner } = await import('@/components/RemCoverBanner')
const { RemCoverPicker } = await import('@/components/RemCoverPicker')
const { DocumentEditor } = await import('@/components/DocumentEditor')
const { FolderView } = await import('@/components/FolderView')

function makeRem(overrides: Partial<Rem> & { id: string }): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    type: 'document',
    content: 'Untitled',
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 1000,
    updatedHlc: '1000-0000-node',
    deletedAt: null,
    ...overrides,
  }
}

describe('RemCover components and integrations', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    saveImageFileMock.mockReset()
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('RemCoverBanner renders preset cover and fires change/remove callbacks', async () => {
    const onOpenPicker = vi.fn()
    const onRemove = vi.fn()

    await act(async () => {
      root.render(
        <RemCoverBanner
          cover={{ src: 'preset:aurora', positionY: 50 }}
          onOpenPicker={onOpenPicker}
          onRemove={onRemove}
        />,
      )
    })

    const banner = container.querySelector('[data-testid="rem-cover-banner"]')
    expect(banner).not.toBeNull()
    const backdrop = banner?.querySelector('[data-cover-preset-backdrop]')
    expect(backdrop?.getAttribute('data-cover-preset-id')).toBe('aurora')
    expect(backdrop?.querySelector('svg')).toBeNull()
    // Preset covers do not offer vertical reposition
    expect(
      container.querySelector('[data-testid="cover-reposition-btn"]'),
    ).toBeNull()

    await act(async () => {
      ;(
        container.querySelector(
          '[data-testid="cover-change-btn"]',
        ) as HTMLButtonElement
      ).click()
      ;(
        container.querySelector(
          '[data-testid="cover-remove-btn"]',
        ) as HTMLButtonElement
      ).click()
    })

    expect(onOpenPicker).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('RemCoverBanner renders external image cover, repositions via keyboard, and saves/cancels', async () => {
    const onUpdatePosition = vi.fn()

    await act(async () => {
      root.render(
        <RemCoverBanner
          cover={{ src: 'https://example.com/pano.jpg', positionY: 40 }}
          onOpenPicker={vi.fn()}
          onUpdatePosition={onUpdatePosition}
          onRemove={vi.fn()}
        />,
      )
    })

    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    expect(img?.style.objectPosition).toBe('50% 40%')

    // Enter reposition mode
    await act(async () => {
      ;(
        container.querySelector(
          '[data-testid="cover-reposition-btn"]',
        ) as HTMLButtonElement
      ).click()
    })

    const banner = container.querySelector(
      '[data-testid="rem-cover-banner"]',
    ) as HTMLDivElement
    expect(banner.getAttribute('role')).toBe('slider')
    expect(banner.getAttribute('aria-valuenow')).toBe('40')

    await act(async () => {
      banner.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      )
      banner.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      )
    })
    expect(banner.getAttribute('aria-valuenow')).toBe('50')

    // Save
    await act(async () => {
      ;(
        container.querySelector(
          '[data-testid="cover-reposition-save"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(onUpdatePosition).toHaveBeenCalledWith(50)
    expect(banner.getAttribute('role')).toBeNull()

    // Enter reposition mode again and cancel
    await act(async () => {
      ;(
        container.querySelector(
          '[data-testid="cover-reposition-btn"]',
        ) as HTMLButtonElement
      ).click()
    })
    await act(async () => {
      banner.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
      )
    })
    await act(async () => {
      ;(
        container.querySelector(
          '[data-testid="cover-reposition-cancel"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(onUpdatePosition).toHaveBeenCalledTimes(1)
    expect(img?.style.objectPosition).toBe('50% 40%')
  })

  it('RemCoverBanner switches between light and dark cover variants and focal points', async () => {
    const cover = {
      src: 'https://example.com/light.jpg',
      positionY: 25,
      darkSrc: 'https://example.com/dark.jpg',
      darkPositionY: 80,
    }

    await act(async () => {
      root.render(<RemCoverBanner cover={cover} colorScheme="light" />)
    })
    let img = container.querySelector('img')
    expect(img?.getAttribute('src')).toBe('https://example.com/light.jpg')
    expect(img?.style.objectPosition).toBe('50% 25%')

    await act(async () => {
      root.render(<RemCoverBanner cover={cover} colorScheme="dark" />)
    })
    img = container.querySelector('img')
    expect(img?.getAttribute('src')).toBe('https://example.com/dark.jpg')
    expect(img?.style.objectPosition).toBe('50% 80%')
  })

  it('RemCoverBanner updates reactive cover styling when iconColor or colorScheme changes', async () => {
    const cover = { src: 'preset:match-glow', positionY: 50 }

    await act(async () => {
      root.render(
        <RemCoverBanner cover={cover} iconColor="emerald" colorScheme="light" />,
      )
    })
    let backdrop = container.querySelector(
      '[data-cover-preset-backdrop]',
    ) as HTMLDivElement
    expect(backdrop.getAttribute('data-cover-reactive')).toBe('true')
    const lightEmeraldBg = backdrop.style.background

    await act(async () => {
      root.render(
        <RemCoverBanner cover={cover} iconColor="rose" colorScheme="dark" />,
      )
    })
    backdrop = container.querySelector(
      '[data-cover-preset-backdrop]',
    ) as HTMLDivElement
    expect(backdrop.style.background).not.toBe(lightEmeraldBg)
  })

  it('RemCoverPicker supports Gallery selection, Link validation, Upload, and Remove', async () => {
    const onSelectCover = vi.fn()
    const onRemoveCover = vi.fn()
    const onClose = vi.fn()

    await act(async () => {
      root.render(
        <RemCoverPicker
          open
          currentCover={{ src: 'preset:aurora', positionY: 50 }}
          onSelectCover={onSelectCover}
          onRemoveCover={onRemoveCover}
          onClose={onClose}
        />,
      )
    })

    // 1-click adaptive Light & Dark pair ("Day & Sunset")
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-cover-pair="day-sunset"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(onSelectCover).toHaveBeenCalledWith({
      src: 'preset:daylight',
      positionY: 50,
      darkSrc: 'preset:golden-hour',
      darkPositionY: 50,
    })
    expect(onClose).toHaveBeenCalledTimes(1)

    // Gallery preset selection in "Same for both" mode closes immediately
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-cover-preset="coral-bloom"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(onSelectCover).toHaveBeenLastCalledWith({
      src: 'preset:coral-bloom',
      positionY: 50,
    })
    expect(onClose).toHaveBeenCalledTimes(2)

    // Surprise me shuffle picks a valid preset different from current
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="cover-picker-random"]',
        ) as HTMLButtonElement
      ).click()
    })
    const randomCall = onSelectCover.mock.calls.at(-1)?.[0] as {
      src: string
      positionY: number
    }
    expect(randomCall.src.startsWith('preset:')).toBe(true)
    expect(randomCall.src).not.toBe('preset:aurora')
    expect(onClose).toHaveBeenCalledTimes(3)

    // Switching to Dark target preserves light src and keeps picker open
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="cover-target-dark"]',
        ) as HTMLButtonElement
      ).click()
    })
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-cover-preset="blueprint-grid"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(onSelectCover).toHaveBeenLastCalledWith({
      src: 'preset:aurora',
      positionY: 50,
      darkSrc: 'preset:blueprint-grid',
      darkPositionY: 50,
    })
    expect(onClose).toHaveBeenCalledTimes(3)
    expect(
      document.body.querySelector('[data-testid="cover-picker-done"]'),
    ).not.toBeNull()

    // Switch back to Same for both
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="cover-target-both"]',
        ) as HTMLButtonElement
      ).click()
    })

    // Remove cover button
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="cover-picker-remove"]',
        ) as HTMLButtonElement
      ).click()
    })
    expect(onRemoveCover).toHaveBeenCalledTimes(1)

    // Switch to Link tab and apply URL
    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="cover-tab-link"]',
        ) as HTMLButtonElement
      ).click()
    })
    const input = document.body.querySelector(
      '[data-testid="cover-link-input"]',
    ) as HTMLInputElement
    const applyBtn = document.body.querySelector(
      '[data-testid="cover-link-apply"]',
    ) as HTMLButtonElement
    expect(applyBtn.disabled).toBe(true)

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set
      setter?.call(input, 'javascript:alert(1)')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(applyBtn.disabled).toBe(true)

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set
      setter?.call(input, 'https://example.com/banner.webp')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(applyBtn.disabled).toBe(false)

    await act(async () => {
      applyBtn.closest('form')!.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    expect(onSelectCover).toHaveBeenLastCalledWith({
      src: 'https://example.com/banner.webp',
      positionY: 50,
    })

    // Switch to Upload tab and upload image
    saveImageFileMock.mockResolvedValue({
      id: 'hash_cover_99',
      mimeType: 'image/webp',
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
      size: 3,
      width: 1600,
      height: 400,
      createdAt: 1,
    })

    await act(async () => {
      ;(
        document.body.querySelector(
          '[data-testid="cover-tab-upload"]',
        ) as HTMLButtonElement
      ).click()
    })
    const fileInput = document.body.querySelector(
      '[data-testid="cover-upload-input"]',
    ) as HTMLInputElement
    const file = new File([new Uint8Array([1, 2, 3])], 'cover.png', {
      type: 'image/png',
    })
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [file],
    })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(saveImageFileMock).toHaveBeenCalledWith(file, {
      maxDimension: 2200,
      quality: 0.84,
    })
    expect(onSelectCover).toHaveBeenLastCalledWith({
      src: 'media:hash_cover_99',
      positionY: 50,
    })
  })

  it('DocumentEditor renders cover above header and opens Cover picker from More menu', async () => {
    const doc = makeRem({
      id: 'doc-1',
      type: 'document',
      content: 'Scenic Note',
      cover: { src: 'preset:dunes', positionY: 50 },
    })

    await act(async () => {
      root.render(
        <DocumentEditor
          allRems={[doc]}
          allCards={[]}
          examPlans={[]}
          reviewLogs={[]}
          settings={loadAppSettings()}
          activeRemId="doc-1"
          onSelectRem={vi.fn()}
          onStudyScope={vi.fn()}
          onStudyExamPlan={vi.fn()}
          onOpenExam={vi.fn()}
        />,
      )
    })

    expect(
      container.querySelector('[data-testid="rem-cover-banner"]'),
    ).not.toBeNull()

    await act(async () => {
      ;(
        container.querySelector(
          '[data-testid="doc-more-menu-btn"]',
        ) as HTMLButtonElement
      ).click()
    })

    const coverMenuItem = document.body.querySelector(
      '[data-testid="doc-menu-cover"]',
    ) as HTMLButtonElement | null
    expect(coverMenuItem).not.toBeNull()
    expect(coverMenuItem?.textContent).toContain('Change cover')

    await act(async () => {
      coverMenuItem!.click()
    })
    expect(
      document.body.querySelector('[data-testid="rem-cover-picker"]'),
    ).not.toBeNull()
  })

  it('FolderView renders cover above header and opens Cover picker from More menu', async () => {
    const folder = makeRem({
      id: 'folder-1',
      type: 'folder',
      content: 'Geography',
      cover: { src: 'preset:waves', positionY: 50 },
    })

    await act(async () => {
      root.render(
        <FolderView
          folder={folder}
          allRems={[folder]}
          allCards={[]}
          examPlans={[]}
          reviewLogs={[]}
          settings={loadAppSettings()}
          onSelectRem={vi.fn()}
          onStudyScope={vi.fn()}
          onStudyExamPlan={vi.fn()}
          onOpenExam={vi.fn()}
        />,
      )
    })

    expect(
      container.querySelector('[data-testid="rem-cover-banner"]'),
    ).not.toBeNull()

    await act(async () => {
      ;(
        container.querySelector(
          '[data-testid="folder-more-menu-btn"]',
        ) as HTMLButtonElement
      ).click()
    })

    const coverMenuItem = document.body.querySelector(
      '[data-testid="folder-menu-cover"]',
    ) as HTMLButtonElement | null
    expect(coverMenuItem).not.toBeNull()
    expect(coverMenuItem?.textContent).toContain('Change cover')

    await act(async () => {
      coverMenuItem!.click()
    })
    expect(
      document.body.querySelector('[data-testid="rem-cover-picker"]'),
    ).not.toBeNull()
  })

  it('renders breadcrumb as a floating pill inside the cover banner without duplicating it below', async () => {
    const parent = makeRem({
      id: 'parent-folder',
      type: 'folder',
      content: 'Angielski',
    })
    const doc = makeRem({
      id: 'doc-nested',
      parentId: 'parent-folder',
      type: 'document',
      content: 'Unit 5',
      cover: { src: 'preset:daylight', positionY: 50, darkSrc: 'preset:golden-hour', darkPositionY: 50 },
    })

    await act(async () => {
      root.render(
        <DocumentEditor
          allRems={[parent, doc]}
          allCards={[]}
          examPlans={[]}
          reviewLogs={[]}
          settings={loadAppSettings()}
          activeRemId="doc-nested"
          onSelectRem={vi.fn()}
          onStudyScope={vi.fn()}
          onStudyExamPlan={vi.fn()}
          onOpenExam={vi.fn()}
        />,
      )
    })

    const docBanner = container.querySelector('[data-testid="rem-cover-banner"]')
    expect(
      docBanner?.querySelector('[data-testid="doc-cover-breadcrumb-pill"]'),
    ).not.toBeNull()
    expect(
      container.querySelectorAll('nav[aria-label="Breadcrumb"]'),
    ).toHaveLength(1)
    expect(
      container
        .querySelector('[data-testid="doc-appearance-trigger"]')
        ?.className,
    ).toContain('-mt-7')

    const subFolder = makeRem({
      id: 'sub-folder',
      parentId: 'parent-folder',
      type: 'folder',
      content: 'Grammar',
      cover: { src: 'preset:golden-hour', positionY: 50 },
    })

    await act(async () => {
      root.render(
        <FolderView
          folder={subFolder}
          allRems={[parent, subFolder]}
          allCards={[]}
          examPlans={[]}
          reviewLogs={[]}
          settings={loadAppSettings()}
          onSelectRem={vi.fn()}
          onStudyScope={vi.fn()}
          onStudyExamPlan={vi.fn()}
          onOpenExam={vi.fn()}
        />,
      )
    })

    const folderBanner = container.querySelector('[data-testid="rem-cover-banner"]')
    expect(
      folderBanner?.querySelector('[data-testid="folder-cover-breadcrumb-pill"]'),
    ).not.toBeNull()
    expect(
      container.querySelectorAll('nav[aria-label="Breadcrumb"]'),
    ).toHaveLength(1)
    expect(
      container
        .querySelector('[data-testid="folder-appearance-trigger"]')
        ?.className,
    ).toContain('-mt-7')
  })
})
