import { useEffect, useMemo, useState } from 'react'
import { FilePlus2, LayoutTemplate, Search, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { stripBlockPrefix } from '@/lib/markdownParser'
import {
  BUILTIN_TEMPLATES,
  extractTemplateTreeFromRem,
  resolveTemplatePlaceholders,
  type StudyTemplate,
  type TemplateBulletSpec,
} from '@/lib/templates'
import { cn } from '@/lib/utils'
import type { Rem } from '@/types/domain'

interface TemplatePickerModalProps {
  open: boolean
  mode: 'insert' | 'create_doc'
  allRems: Rem[]
  onClose: () => void
  onSelectTemplate: (template: StudyTemplate, newDocTitle?: string) => void
  onManageTemplates?: () => void
}

function TemplateTreePreview({
  items,
  depth = 0,
}: {
  items: TemplateBulletSpec[]
  depth?: number
}) {
  if (items.length === 0) return null
  return (
    <ul className={cn('space-y-1', depth > 0 && 'pl-3.5 border-l border-border/60 ml-1')}>
      {items.map((item, idx) => (
        <li key={idx} className="space-y-1">
          <div className="flex items-start gap-1.5 text-xs text-foreground/90">
            <span className="mt-[0.45em] size-1.5 rounded-full bg-primary/70 shrink-0" />
            <span className="break-words">
              {resolveTemplatePlaceholders(item.content) || (
                <span className="italic text-muted-foreground">Empty bullet</span>
              )}
            </span>
          </div>
          {item.children && item.children.length > 0 && (
            <TemplateTreePreview items={item.children} depth={depth + 1} />
          )}
        </li>
      ))}
    </ul>
  )
}

export function TemplatePickerModal({
  open,
  mode,
  allRems,
  onClose,
  onSelectTemplate,
  onManageTemplates,
}: TemplatePickerModalProps) {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string>(
    BUILTIN_TEMPLATES[0]?.id ?? '',
  )
  const [docTitleDraft, setDocTitleDraft] = useState('')

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  const allTemplates = useMemo<StudyTemplate[]>(() => {
    const userTemplates: StudyTemplate[] = allRems
      .filter((r) => r.deletedAt === null && r.isTemplate)
      .map((r) => {
        const tree = extractTemplateTreeFromRem(allRems, r.id)
        return {
          id: `user-${r.id}`,
          name: stripBlockPrefix(r.content) || 'Untitled Template',
          description: `${tree.length} top-level ${tree.length === 1 ? 'bullet' : 'bullets'} · Saved note`,
          isBuiltin: false,
          sourceRemId: r.id,
          items: tree,
        }
      })
    return [...userTemplates, ...BUILTIN_TEMPLATES]
  }, [allRems])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allTemplates
    return allTemplates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    )
  }, [allTemplates, query])

  const activeTemplate = useMemo(
    () =>
      filtered.find((t) => t.id === selectedId) ??
      filtered[0] ??
      allTemplates[0] ??
      null,
    [filtered, selectedId, allTemplates],
  )

  if (!open) return null

  return (
    <div
      data-testid="template-picker-modal"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-[max(2rem,env(safe-area-inset-top))] sm:pt-[10vh] px-3 sm:px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Choose a template"
        className="w-full max-w-2xl rounded-xl border bg-popover text-popover-foreground shadow-2xl overflow-hidden flex flex-col max-h-[82dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <LayoutTemplate className="size-4 text-primary shrink-0" />
            <h2 className="text-sm font-semibold truncate">
              {mode === 'create_doc'
                ? 'New Document from Template'
                : 'Insert Template'}
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onManageTemplates && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="template-manage-btn"
                onClick={() => {
                  onClose()
                  onManageTemplates()
                }}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                Manage templates
              </Button>
            )}
            <button
              type="button"
              aria-label="Close templates"
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="border-b px-3 py-2 flex items-center gap-2 shrink-0">
          <Search className="size-3.5 text-muted-foreground shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search templates..."
            aria-label="Search templates"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x overflow-hidden">
          <div className="overflow-y-auto p-2 space-y-1">
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No matching templates.
              </p>
            ) : (
              filtered.map((tpl) => {
                const isSelected = activeTemplate?.id === tpl.id
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    data-template-option={tpl.id}
                    onClick={() => setSelectedId(tpl.id)}
                    className={cn(
                      'w-full rounded-lg px-3 py-2 text-left transition-colors cursor-pointer space-y-0.5',
                      isSelected
                        ? 'bg-accent text-accent-foreground'
                        : 'hover:bg-accent/50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">
                        {tpl.name}
                      </span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground shrink-0">
                        {tpl.isBuiltin ? 'Built-in' : 'Saved'}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">
                      {tpl.description}
                    </p>
                  </button>
                )
              })
            )}
          </div>

          <div className="overflow-y-auto p-3.5 bg-card/30 space-y-3">
            {activeTemplate ? (
              <>
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold">
                    {activeTemplate.name}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {activeTemplate.description}
                  </div>
                </div>
                <div className="border-t pt-2.5">
                  <TemplateTreePreview items={activeTemplate.items} />
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Select a template to preview.
              </p>
            )}
          </div>
        </div>

        <div className="border-t px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0 bg-background/60">
          {mode === 'create_doc' ? (
            <input
              type="text"
              value={docTitleDraft}
              onChange={(e) => setDocTitleDraft(e.target.value)}
              placeholder={
                activeTemplate
                  ? `Title (default: ${activeTemplate.name})`
                  : 'Document title...'
              }
              aria-label="New document title"
              className="flex-1 rounded-md border bg-background px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-ring"
            />
          ) : (
            <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
              <Sparkles className="size-3 text-primary" />
              Inserts bullets into your current note
            </span>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              data-testid="template-apply-btn"
              disabled={!activeTemplate}
              className="gap-1.5"
              onClick={() => {
                if (!activeTemplate) return
                onSelectTemplate(
                  activeTemplate,
                  mode === 'create_doc'
                    ? docTitleDraft.trim() || activeTemplate.name
                    : undefined,
                )
                onClose()
              }}
            >
              <FilePlus2 className="size-3.5" />
              <span>
                {mode === 'create_doc' ? 'Create Document' : 'Insert Template'}
              </span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
