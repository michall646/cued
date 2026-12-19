import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Image as ImageIcon,
  ImageOff,
  Link2,
  Loader2,
  Moon,
  Shuffle,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { CoverPresetBackdrop } from '@/components/RemCoverBanner'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { saveImageFile } from '@/db/mediaRepository'
import { makeMediaUrl } from '@/lib/media'
import {
  DEFAULT_COVER_POSITION_Y,
  REM_COVER_PAIRS,
  REM_COVER_PRESET_CATEGORIES,
  REM_COVER_PRESETS,
  applyCoverForTarget,
  getCoverPresetById,
  getCoverPresetForSrc,
  hasSeparateDarkCover,
  isExternalCoverUrl,
  makeCoverPresetSrc,
  parseCoverPresetId,
  pickRandomCoverPreset,
  resolveCoverForScheme,
  resolveCoverPresetVisual,
  type RemCoverTarget,
} from '@/lib/remCover'
import { useColorScheme } from '@/lib/useColorScheme'
import { useResolvedImageSrc } from '@/lib/useResolvedImageSrc'
import { cn } from '@/lib/utils'
import type { RemColor, RemCover } from '@/types/domain'

interface RemCoverPickerProps {
  open: boolean
  currentCover: RemCover | null | undefined
  iconColor?: RemColor | null
  onSelectCover: (cover: RemCover) => void
  onRemoveCover: () => void
  onClose: () => void
}

type CoverTab = 'gallery' | 'upload' | 'link'

function CoverMiniThumb({
  src,
  positionY = 50,
  iconColor,
  colorScheme,
}: {
  src: string | null | undefined
  positionY?: number
  iconColor?: RemColor | null
  colorScheme?: 'light' | 'dark'
}) {
  const preset = src ? getCoverPresetForSrc(src) : null
  const { resolvedUrl } = useResolvedImageSrc(!src || preset ? '' : src)

  if (!src) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-muted/40 text-[10px] text-muted-foreground">
        None
      </div>
    )
  }
  if (preset) {
    return (
      <CoverPresetBackdrop
        preset={preset}
        iconColor={iconColor}
        colorScheme={colorScheme}
      />
    )
  }
  if (!resolvedUrl) {
    return <div className="w-full h-full bg-muted/50" />
  }
  return (
    <img
      src={resolvedUrl}
      alt=""
      style={{ objectPosition: `50% ${positionY}%` }}
      className="w-full h-full object-cover"
    />
  )
}

function RemCoverPickerDialog({
  currentCover,
  iconColor,
  onSelectCover,
  onRemoveCover,
  onClose,
}: Omit<RemCoverPickerProps, 'open'>) {
  const activeScheme = useColorScheme()
  const [target, setTarget] = useState<RemCoverTarget>(() =>
    hasSeparateDarkCover(currentCover) ? activeScheme : 'both',
  )
  const [tab, setTab] = useState<CoverTab>('gallery')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [linkDraftByTarget, setLinkDraftByTarget] = useState<
    Partial<Record<RemCoverTarget, string>>
  >({})
  const [linkError, setLinkError] = useState<string | null>(null)
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const hasModePair = hasSeparateDarkCover(currentCover)
  const lightResolved = currentCover
    ? resolveCoverForScheme(currentCover, 'light')
    : null
  const darkResolved = currentCover
    ? resolveCoverForScheme(currentCover, 'dark')
    : null
  const targetResolved =
    target === 'dark' ? darkResolved : lightResolved

  const activePresetId = targetResolved?.src
    ? parseCoverPresetId(targetResolved.src)
    : null

  const defaultExternalForTarget =
    targetResolved?.src && isExternalCoverUrl(targetResolved.src)
      ? targetResolved.src
      : ''
  const linkDraft = linkDraftByTarget[target] ?? defaultExternalForTarget
  const trimmedLink = linkDraft.trim()
  const isLinkValid = Boolean(trimmedLink && isExternalCoverUrl(trimmedLink))
  const previewFailed = Boolean(isLinkValid && failedPreviewUrl === trimmedLink)

  function commitSrc(src: string) {
    const nextCover = applyCoverForTarget(currentCover, target, {
      src,
      positionY: DEFAULT_COVER_POSITION_Y,
    })
    onSelectCover(nextCover)
    if (target === 'both') {
      onClose()
    }
  }

  function handleUnifySameForBoth() {
    if (!currentCover) return
    const chosen =
      activeScheme === 'dark' && currentCover.darkSrc
        ? { src: currentCover.darkSrc, positionY: currentCover.darkPositionY ?? 50 }
        : { src: currentCover.src, positionY: currentCover.positionY }
    onSelectCover({
      src: chosen.src,
      positionY: chosen.positionY,
    })
    setTarget('both')
  }

  async function processImageFile(file: File | Blob) {
    if (!file.type || !file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WebP, GIF, or SVG).')
      return
    }
    setUploading(true)
    setUploadError(null)
    try {
      const asset = await saveImageFile(file, {
        maxDimension: 2200,
        quality: 0.84,
      })
      commitSrc(makeMediaUrl(asset.id))
      setUploading(false)
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Could not save this image as a cover.',
      )
      setUploading(false)
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const active = document.activeElement
      if (
        tab === 'link' &&
        (active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement)
      ) {
        return
      }
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            e.preventDefault()
            setTab('upload')
            void processImageFile(file)
            return
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  function handleLinkSubmit(e: FormEvent) {
    e.preventDefault()
    if (!trimmedLink) {
      setLinkError('Enter an image URL.')
      return
    }
    if (!isExternalCoverUrl(trimmedLink)) {
      setLinkError('URL must start with https:// or http://')
      return
    }
    setLinkError(null)
    commitSrc(trimmedLink)
  }

  return (
    <div
      data-testid="rem-cover-picker"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-[max(1.5rem,env(safe-area-inset-top))] sm:pt-[7vh] px-3 sm:px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose cover"
        className="w-full max-w-2xl rounded-xl border bg-popover text-popover-foreground shadow-2xl overflow-hidden flex flex-col max-h-[86dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ImageIcon className="size-4 text-primary shrink-0" />
            <h2 className="text-sm font-semibold truncate">Cover</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {currentCover && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="cover-picker-remove"
                onClick={() => {
                  onRemoveCover()
                  onClose()
                }}
                className="h-7 px-2 gap-1 text-xs text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
                <span>Remove cover</span>
              </Button>
            )}
            {target !== 'both' && (
              <Button
                type="button"
                size="sm"
                data-testid="cover-picker-done"
                onClick={onClose}
                className="h-7 px-2.5 text-xs"
              >
                Done
              </Button>
            )}
            <button
              type="button"
              aria-label="Close cover picker"
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Light / Dark Mode Target Switcher */}
        <div className="px-4 pt-3 pb-2 border-b border-border/60 space-y-2.5 shrink-0 bg-muted/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Cover theme target"
              className="inline-flex rounded-lg border border-border bg-muted/65 p-0.5 gap-0.5"
            >
              <button
                type="button"
                data-testid="cover-target-both"
                aria-pressed={target === 'both'}
                onClick={() => setTarget('both')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  target === 'both'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span>Same for both</span>
              </button>
              <button
                type="button"
                data-testid="cover-target-light"
                aria-pressed={target === 'light'}
                onClick={() => setTarget('light')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  target === 'light'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Sun className="size-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                data-testid="cover-target-dark"
                aria-pressed={target === 'dark'}
                onClick={() => setTarget('dark')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  target === 'dark'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Moon className="size-3.5" />
                <span>Dark</span>
              </button>
            </div>

            {hasModePair && (
              <button
                type="button"
                onClick={handleUnifySameForBoth}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline-offset-2 hover:underline cursor-pointer"
              >
                Use same for both
              </button>
            )}
          </div>

          {target !== 'both' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTarget('light')}
                className={cn(
                  'flex items-center gap-2 rounded-lg border p-1.5 text-left transition-colors cursor-pointer bg-background',
                  target === 'light'
                    ? 'border-primary ring-1 ring-primary/40'
                    : 'border-border/70 hover:border-foreground/30',
                )}
              >
                <div className="h-8 w-14 rounded overflow-hidden border border-border/60 shrink-0">
                  <CoverMiniThumb
                    src={lightResolved?.src}
                    positionY={lightResolved?.positionY}
                    iconColor={iconColor}
                    colorScheme="light"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-semibold">
                    <Sun className="size-3 text-muted-foreground shrink-0" />
                    <span>Light mode</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    {target === 'light' ? 'Editing now' : 'Click to edit'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTarget('dark')}
                className={cn(
                  'flex items-center gap-2 rounded-lg border p-1.5 text-left transition-colors cursor-pointer bg-background',
                  target === 'dark'
                    ? 'border-primary ring-1 ring-primary/40'
                    : 'border-border/70 hover:border-foreground/30',
                )}
              >
                <div className="h-8 w-14 rounded overflow-hidden border border-border/60 shrink-0">
                  <CoverMiniThumb
                    src={darkResolved?.src}
                    positionY={darkResolved?.positionY}
                    iconColor={iconColor}
                    colorScheme="dark"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-semibold">
                    <Moon className="size-3 text-muted-foreground shrink-0" />
                    <span>Dark mode</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    {target === 'dark' ? 'Editing now' : 'Click to edit'}
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Source Tabs */}
        <Tabs<CoverTab> value={tab} onValueChange={setTab}>
          <div className="px-4 pt-3 pb-2 shrink-0">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="gallery" data-testid="cover-tab-gallery">
                <ImageIcon className="size-3.5" />
                <span>Gallery</span>
              </TabsTrigger>
              <TabsTrigger value="upload" data-testid="cover-tab-upload">
                <Upload className="size-3.5" />
                <span>Upload</span>
              </TabsTrigger>
              <TabsTrigger value="link" data-testid="cover-tab-link">
                <Link2 className="size-3.5" />
                <span>Link</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 overflow-y-auto px-4 pb-4 pt-1">
            <TabsContent value="gallery" className="space-y-4">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-[11px] text-muted-foreground">
                  {REM_COVER_PAIRS.length} adaptive pairs &middot; {REM_COVER_PRESETS.length} covers
                </span>
                <button
                  type="button"
                  data-testid="cover-picker-random"
                  onClick={() => {
                    const preset = pickRandomCoverPreset(activePresetId)
                    commitSrc(makeCoverPresetSrc(preset.id))
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-accent transition-colors cursor-pointer"
                >
                  <Shuffle className="size-3 shrink-0" />
                  <span>Surprise me</span>
                </button>
              </div>

              {/* 1-Click Adaptive Light & Dark Pairs */}
              <div className="space-y-2">
                <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground px-0.5">
                  Light &amp; Dark Pairs
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {REM_COVER_PAIRS.map((pair) => {
                    const lightPreset = getCoverPresetById(pair.lightId)
                    const darkPreset = getCoverPresetById(pair.darkId)
                    if (!lightPreset || !darkPreset) return null
                    const isPairSelected = Boolean(
                      currentCover &&
                        parseCoverPresetId(currentCover.src) === pair.lightId &&
                        parseCoverPresetId(currentCover.darkSrc ?? '') ===
                          pair.darkId,
                    )
                    return (
                      <button
                        key={pair.id}
                        type="button"
                        data-cover-pair={pair.id}
                        aria-label={`Apply ${pair.label} light and dark cover pair`}
                        aria-pressed={isPairSelected}
                        onClick={() => {
                          onSelectCover({
                            src: makeCoverPresetSrc(pair.lightId),
                            positionY: DEFAULT_COVER_POSITION_Y,
                            darkSrc: makeCoverPresetSrc(pair.darkId),
                            darkPositionY: DEFAULT_COVER_POSITION_Y,
                          })
                          onClose()
                        }}
                        className={cn(
                          'group relative h-16 sm:h-[74px] rounded-lg overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isPairSelected
                            ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-popover'
                            : 'border-border/70 hover:border-foreground/40 hover:scale-[1.01]',
                        )}
                      >
                        <div className="grid grid-cols-2 w-full h-full">
                          <div className="relative h-full overflow-hidden">
                            <CoverPresetBackdrop preset={lightPreset} />
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 left-1.5 flex size-4 items-center justify-center rounded-full bg-white/75 text-zinc-900 shadow-2xs"
                            >
                              <Sun className="size-2.5" />
                            </span>
                          </div>
                          <div className="relative h-full overflow-hidden border-l border-white/25">
                            <CoverPresetBackdrop preset={darkPreset} />
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-black/55 text-white shadow-2xs"
                            >
                              <Moon className="size-2.5" />
                            </span>
                          </div>
                        </div>
                        <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center">
                          <span className="inline-block max-w-full truncate rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                            {pair.label}
                          </span>
                        </div>
                        {isPairSelected && (
                          <span className="absolute top-1.5 left-1/2 -translate-x-1/2 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                            <Check className="size-2.5 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
              {REM_COVER_PRESET_CATEGORIES.map((category) => {
                const items = REM_COVER_PRESETS.filter(
                  (p) => p.category === category,
                )
                const previewScheme =
                  target === 'dark'
                    ? 'dark'
                    : target === 'light'
                      ? 'light'
                      : activeScheme
                return (
                  <div key={category} className="space-y-2">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        {category}
                      </span>
                      {category === 'Matches Color' && (
                        <span className="text-[10px] text-muted-foreground">
                          {iconColor
                            ? `Reacts to ${iconColor} icon & mode`
                            : 'Reacts to icon color & mode'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {items.map((preset) => {
                        const selected = activePresetId === preset.id
                        const visual = resolveCoverPresetVisual(preset, {
                          iconColor,
                          colorScheme: previewScheme,
                        })
                        const isLightTone = visual.tone === 'light'
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-cover-preset={preset.id}
                            aria-label={`Select ${preset.label} cover`}
                            aria-pressed={selected}
                            onClick={() =>
                              commitSrc(makeCoverPresetSrc(preset.id))
                            }
                            className={cn(
                              'group relative h-16 sm:h-[74px] rounded-lg overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              selected
                                ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-popover'
                                : 'border-border/70 hover:border-foreground/40 hover:scale-[1.01]',
                            )}
                          >
                            <CoverPresetBackdrop
                              preset={preset}
                              iconColor={iconColor}
                              colorScheme={previewScheme}
                            />
                            <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center">
                              <span
                                className={cn(
                                  'inline-block max-w-full truncate rounded px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-xs',
                                  isLightTone
                                    ? 'bg-white/80 text-zinc-900 shadow-2xs'
                                    : 'bg-black/55 text-white',
                                )}
                              >
                                {preset.label}
                              </span>
                            </div>
                            {selected && (
                              <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                                <Check className="size-2.5 stroke-[3]" />
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </TabsContent>

            <TabsContent value="upload" className="space-y-3 pt-1">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  const file = e.dataTransfer.files?.[0]
                  if (file) {
                    void processImageFile(file)
                  }
                }}
                className={cn(
                  'rounded-xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors space-y-3',
                  dragActive
                    ? 'border-primary bg-primary/8'
                    : 'border-border bg-muted/25',
                )}
              >
                <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  {uploading ? (
                    <Loader2 className="size-5 animate-spin text-primary" />
                  ) : (
                    <Upload className="size-5" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    {uploading
                      ? 'Saving cover image...'
                      : 'Drop an image here, or paste from clipboard'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {target === 'both'
                      ? 'Wide panoramic images work best. Stored locally in your workspace.'
                      : `Saving to your ${target} mode cover. Stored locally in your workspace.`}
                  </p>
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    data-testid="cover-upload-input"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) {
                        void processImageFile(file)
                      }
                      e.target.value = ''
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose image
                  </Button>
                </div>
              </div>

              {uploadError && (
                <p className="text-xs text-destructive" role="alert">
                  {uploadError}
                </p>
              )}
            </TabsContent>

            <TabsContent value="link" className="space-y-3 pt-1">
              <form onSubmit={handleLinkSubmit} className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="cover-link-url-input"
                    className="text-xs font-medium text-foreground"
                  >
                    {target === 'both'
                      ? 'Image URL'
                      : `${target === 'dark' ? 'Dark' : 'Light'} mode image URL`}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="cover-link-url-input"
                      data-testid="cover-link-input"
                      type="text"
                      value={linkDraft}
                      onChange={(e) => {
                        const val = e.target.value
                        setLinkDraftByTarget((prev) => ({
                          ...prev,
                          [target]: val,
                        }))
                        setLinkError(null)
                      }}
                      placeholder="https://example.com/banner.jpg"
                      aria-label="Cover image URL"
                      className="flex-1 min-w-0 h-9 rounded-md border border-input bg-background px-3 text-base sm:text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      data-testid="cover-link-apply"
                      disabled={!isLinkValid}
                      className="h-9 shrink-0"
                    >
                      Apply cover
                    </Button>
                  </div>
                  {linkError ? (
                    <p className="text-xs text-destructive" role="alert">
                      {linkError}
                    </p>
                  ) : (
                    trimmedLink &&
                    !isLinkValid && (
                      <p className="text-xs text-destructive" role="alert">
                        URL must start with https:// or http://
                      </p>
                    )
                  )}
                </div>

                {isLinkValid && (
                  <div className="relative h-28 w-full overflow-hidden rounded-lg border bg-muted/30">
                    {previewFailed ? (
                      <div className="w-full h-full flex items-center justify-center gap-2 text-xs text-muted-foreground">
                        <ImageOff className="size-4 shrink-0" />
                        <span>Could not preview this image URL</span>
                      </div>
                    ) : (
                      <img
                        src={trimmedLink}
                        alt="Cover preview"
                        onError={() => setFailedPreviewUrl(trimmedLink)}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                )}
              </form>
            </TabsContent>
          </div>
        </Tabs>
      </div>
    </div>
  )
}

export function RemCoverPicker({
  open,
  currentCover,
  iconColor,
  onSelectCover,
  onRemoveCover,
  onClose,
}: RemCoverPickerProps) {
  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <RemCoverPickerDialog
      currentCover={currentCover}
      iconColor={iconColor}
      onSelectCover={onSelectCover}
      onRemoveCover={onRemoveCover}
      onClose={onClose}
    />,
    document.body,
  )
}
