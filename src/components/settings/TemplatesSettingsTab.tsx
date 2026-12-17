import { useMemo, useState } from 'react'
import {
  CopyPlus,
  FilePlus2,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { SettingsGroup } from '@/components/settings/SettingsPrimitives'
import { Button } from '@/components/ui/button'
import { createDocumentFromTemplate, setRemIsTemplate } from '@/db/remRepository'
import { stripBlockPrefix } from '@/lib/markdownParser'
import {
  BUILTIN_TEMPLATES,
  extractTemplateTreeFromRem,
  type StudyTemplate,
  type TemplateBulletSpec,
} from '@/lib/templates'
import type { Rem } from '@/types/domain'

interface TemplatesSettingsTabProps {
  allRems: Rem[]
  onSelectRem?: (id: string) => void
  onClose: () => void
  highlightedSettingId?: string | null
}

function summarizeBullets(items: TemplateBulletSpec[]): string[] {
  return items
    .slice(0, 3)
    .map((item) => stripBlockPrefix(item.content).trim())
    .filter(Boolean)
}

export function TemplatesSettingsTab({
  allRems,
  onSelectRem,
  onClose,
  highlightedSettingId,
}: TemplatesSettingsTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null)

  const userTemplates = useMemo<
    Array<{ rem: Rem; name: string; tree: TemplateBulletSpec[] }>
  >(() => {
    return allRems
      .filter((r) => r.deletedAt === null && r.isTemplate)
      .map((r) => ({
        rem: r,
        name: stripBlockPrefix(r.content).trim() || 'Untitled Template',
        tree: extractTemplateTreeFromRem(allRems, r.id),
      }))
  }, [allRems])

  async function handleCreateBlankTemplate() {
    if (busyId) return
    setBusyId('create-new')
    try {
      const doc = await createDocumentFromTemplate(null, 'New Template', [
        { content: '## Overview' },
        { content: 'Key concept :: Explanation' },
      ])
      await setRemIsTemplate(doc.id, true)
      onSelectRem?.(doc.id)
      onClose()
    } finally {
      setBusyId(null)
    }
  }

  async function handleUseTemplate(
    id: string,
    title: string,
    items: TemplateBulletSpec[],
  ) {
    if (busyId) return
    setBusyId(id)
    try {
      const doc = await createDocumentFromTemplate(null, title, items)
      onSelectRem?.(doc.id)
      onClose()
    } finally {
      setBusyId(null)
    }
  }

  async function handleDuplicateBuiltin(tpl: StudyTemplate) {
    if (busyId) return
    setBusyId(`dup-${tpl.id}`)
    try {
      const doc = await createDocumentFromTemplate(
        null,
        `${tpl.name} (Custom)`,
        tpl.items,
      )
      await setRemIsTemplate(doc.id, true)
      onSelectRem?.(doc.id)
      onClose()
    } finally {
      setBusyId(null)
    }
  }

  async function handleRemoveFromTemplates(remId: string) {
    if (busyId) return
    setBusyId(`remove-${remId}`)
    try {
      await setRemIsTemplate(remId, false)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsGroup
        title="How to Use Templates"
        description="Reuse note outlines and flashcard structures anywhere in your workspace."
      >
        <div className="p-3.5 text-xs text-muted-foreground space-y-2">
          <ul className="space-y-1.5 list-disc pl-4">
            <li>
              <span className="font-medium text-foreground">Inside a note:</span>{' '}
              type <code className="rounded bg-muted px-1 py-0.5 text-[11px] font-mono">/template</code>{' '}
              or open <code className="rounded bg-muted px-1 py-0.5 text-[11px] font-mono">&hellip; &rarr; Insert template</code>{' '}
              to insert bullets at the cursor.
            </li>
            <li>
              <span className="font-medium text-foreground">Save any note:</span>{' '}
              open <code className="rounded bg-muted px-1 py-0.5 text-[11px] font-mono">&hellip; &rarr; Save as template</code>{' '}
              in any document to add it to My Saved Templates below.
            </li>
            <li>
              <span className="font-medium text-foreground">Create a new note:</span>{' '}
              use <code className="rounded bg-muted px-1 py-0.5 text-[11px] font-mono">+ New &rarr; New from Template</code>{' '}
              in any folder or press <kbd className="rounded border px-1 py-0.5 text-[10px] font-mono">Ctrl+K</kbd>{' '}
              &rarr; <em>New Document from Template</em>.
            </li>
            <li>
              <span className="font-medium text-foreground">Date placeholder:</span>{' '}
              include <code className="rounded bg-muted px-1 py-0.5 text-[11px] font-mono">{'{{date}}'}</code>{' '}
              anywhere in a template title or bullet to stamp today&apos;s ISO date automatically.
            </li>
          </ul>
        </div>
      </SettingsGroup>

      <SettingsGroup
        title="My Saved Templates"
        description="Documents marked as reusable templates. Editing the source document updates the template."
        settingId="templates-manage"
        highlighted={highlightedSettingId === 'templates-manage'}
        action={
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="settings-new-template-btn"
            disabled={busyId !== null}
            onClick={() => void handleCreateBlankTemplate()}
            className="h-8 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            <span>New Template</span>
          </Button>
        }
      >
        {userTemplates.length === 0 ? (
          <div className="p-4 text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              No custom templates yet. Create one now or mark an existing note via{' '}
              <span className="font-medium text-foreground">
                &hellip; &rarr; Save as template
              </span>
              .
            </span>
          </div>
        ) : (
          userTemplates.map(({ rem, name, tree }) => {
            const preview = summarizeBullets(tree)
            return (
              <div
                key={rem.id}
                data-testid={`user-template-row-${rem.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <LayoutTemplate className="size-3.5 text-primary shrink-0" />
                    <span className="text-xs font-semibold truncate">{name}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground shrink-0">
                      {tree.length} {tree.length === 1 ? 'bullet' : 'bullets'}
                    </span>
                  </div>
                  {preview.length > 0 && (
                    <p className="text-[11px] text-muted-foreground truncate">
                      {preview.join(' · ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId !== null}
                    onClick={() =>
                      void handleUseTemplate(`use-${rem.id}`, name, tree)
                    }
                    className="h-8 px-2.5 text-xs gap-1"
                  >
                    <FilePlus2 className="size-3.5" />
                    <span>Use</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-testid={`edit-template-btn-${rem.id}`}
                    disabled={busyId !== null || !onSelectRem}
                    onClick={() => {
                      onSelectRem?.(rem.id)
                      onClose()
                    }}
                    className="h-8 px-2.5 text-xs gap-1"
                  >
                    <Pencil className="size-3.5" />
                    <span>Edit</span>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    data-testid={`remove-template-btn-${rem.id}`}
                    aria-label={`Remove ${name} from templates`}
                    title="Remove from templates (keeps note)"
                    disabled={busyId !== null}
                    onClick={() => void handleRemoveFromTemplates(rem.id)}
                    className="size-8 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            )
          })
        )}
      </SettingsGroup>

      <SettingsGroup
        title="Built-in Templates"
        description="Ready-to-use study outlines. Use directly or create an editable copy in your workspace."
      >
        {BUILTIN_TEMPLATES.map((tpl) => {
          const preview = summarizeBullets(tpl.items)
          return (
            <div
              key={tpl.id}
              data-testid={`builtin-template-row-${tpl.id}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold truncate">{tpl.name}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground shrink-0">
                    {tpl.items.length} {tpl.items.length === 1 ? 'bullet' : 'bullets'}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground line-clamp-1">
                  {tpl.description}
                </p>
                {preview.length > 0 && (
                  <p className="text-[11px] text-muted-foreground/80 truncate">
                    {preview.join(' · ')}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyId !== null}
                  onClick={() =>
                    void handleUseTemplate(
                      `use-${tpl.id}`,
                      tpl.name,
                      tpl.items,
                    )
                  }
                  className="h-8 px-2.5 text-xs gap-1"
                >
                  <FilePlus2 className="size-3.5" />
                  <span>Use</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-testid={`customize-template-btn-${tpl.id}`}
                  disabled={busyId !== null}
                  onClick={() => void handleDuplicateBuiltin(tpl)}
                  className="h-8 px-2.5 text-xs gap-1"
                >
                  <CopyPlus className="size-3.5" />
                  <span>Customize</span>
                </Button>
              </div>
            </div>
          )
        })}
      </SettingsGroup>
    </div>
  )
}
