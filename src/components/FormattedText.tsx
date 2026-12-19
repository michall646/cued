import { type ReactNode } from 'react'
import { LocalImage } from '@/components/LocalImage'
import { MathFormula } from '@/components/MathFormula'
import { splitClozeAnswerAndHint } from '@/lib/cardParser'
import { getHighlightConfig } from '@/lib/highlights'
import { parseInlineMarkdown, type InlineNode } from '@/lib/markdownParser'
import { cn } from '@/lib/utils'
import type { Rem } from '@/types/domain'

export type WikiLinkOpenRef =
  | string
  | { targetId?: string | null; title: string }

interface FormattedTextProps {
  text: string
  baseOffset?: number
  isSuspended?: boolean
  interactive?: boolean
  compact?: boolean
  remById?: Map<string, Rem>
  onOpenConfig?: () => void
  onOpenReference?: (ref: WikiLinkOpenRef) => void
}

function renderNodes(
  nodes: InlineNode[],
  opts: {
    isSuspended: boolean
    interactive: boolean
    compact: boolean
    remById?: Map<string, Rem>
    onOpenConfig?: () => void
    onOpenReference?: (ref: WikiLinkOpenRef) => void
  },
): ReactNode[] {
  return nodes.map((node, idx) => {
    switch (node.type) {
      case 'text':
        return (
          <span
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
          >
            {node.value}
          </span>
        )

      case 'code':
        return (
          <code
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground border border-border/50"
          >
            {node.value}
          </code>
        )

      case 'cloze': {
        const { answer, hint } = splitClozeAnswerAndHint(node.value)
        const clozeChildren = renderNodes(parseInlineMarkdown(answer), opts)
        const hintBadge = hint ? (
          <span className="ml-1 text-[0.82em] text-muted-foreground font-normal">
            ({hint})
          </span>
        ) : null
        if (opts.interactive && opts.onOpenConfig) {
          return (
            <button
              key={idx}
              type="button"
              data-raw-start={node.rawStart}
              data-raw-end={node.rawEnd}
              title="Click to configure cloze card"
              onClick={(e) => {
                e.stopPropagation()
                opts.onOpenConfig?.()
              }}
              className={cn(
                'inline rounded px-1 py-0.5 mx-0.5 font-medium transition-colors cursor-pointer',
                opts.isSuspended
                  ? 'bg-muted text-muted-foreground line-through'
                  : 'cloze-mark-default hover:opacity-90 border',
              )}
            >
              {clozeChildren}
              {hintBadge}
            </button>
          )
        }
        return (
          <span
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="inline rounded px-1 py-0.5 mx-0.5 cloze-mark-default border font-medium"
          >
            {clozeChildren}
            {hintBadge}
          </span>
        )
      }

      case 'math_inline':
        return (
          <span
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="inline-flex align-baseline"
          >
            <MathFormula
              latex={node.value}
              displayMode={false}
              compact={opts.compact}
            />
          </span>
        )

      case 'math_display':
        return (
          <span
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className={opts.compact ? 'inline-flex align-baseline' : 'block'}
          >
            <MathFormula
              latex={node.value}
              displayMode
              compact={opts.compact}
            />
          </span>
        )

      case 'image':
        return (
          <span
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="inline-block align-middle mx-0.5"
          >
            <LocalImage
              src={node.src}
              alt={node.alt}
              width={node.width}
              compact={opts.compact}
              zoomable={!opts.compact}
            />
          </span>
        )

      case 'wikilink': {
        const liveTarget =
          node.targetId && opts.remById
            ? opts.remById.get(node.targetId)
            : undefined
        const liveTitle =
          liveTarget && liveTarget.deletedAt === null
            ? liveTarget.content.trim()
            : ''
        const displayLabel =
          node.alias || liveTitle || node.title || 'Untitled'
        const openRef: WikiLinkOpenRef = node.targetId
          ? { targetId: node.targetId, title: liveTitle || node.title }
          : node.title
        if (opts.interactive && opts.onOpenReference) {
          return (
            <button
              key={idx}
              type="button"
              data-raw-start={node.rawStart}
              data-raw-end={node.rawEnd}
              title={`Open [[${liveTitle || node.title}]]`}
              onClick={(e) => {
                e.stopPropagation()
                opts.onOpenReference?.(openRef)
              }}
              className="inline rounded px-1 py-0.5 mx-0.5 bg-sky-500/15 text-sky-500 dark:text-sky-400 hover:bg-sky-500/25 border border-sky-500/30 font-medium transition-colors cursor-pointer"
            >
              {displayLabel}
            </button>
          )
        }
        return (
          <span
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="inline rounded px-1 py-0.5 mx-0.5 bg-sky-500/15 text-sky-500 dark:text-sky-400 border border-sky-500/30 font-medium"
          >
            {displayLabel}
          </span>
        )
      }

      case 'tag':
        return (
          <span
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="inline rounded px-1.5 py-0.5 bg-muted text-muted-foreground text-xs font-medium"
          >
            #{node.name}
          </span>
        )

      case 'link':
        return (
          <a
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            href={node.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-sky-500 dark:text-sky-400 underline underline-offset-2 hover:text-sky-300"
          >
            {node.label}
          </a>
        )

      case 'highlight': {
        const cfg = getHighlightConfig(node.color)
        return (
          <mark
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className={cfg?.inlineClass}
          >
            {renderNodes(node.children, opts)}
          </mark>
        )
      }

      case 'bold':
        return (
          <strong
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="font-semibold"
          >
            {renderNodes(node.children, opts)}
          </strong>
        )

      case 'italic':
        return (
          <em
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="italic"
          >
            {renderNodes(node.children, opts)}
          </em>
        )

      case 'bolditalic':
        return (
          <strong
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="font-semibold italic"
          >
            {renderNodes(node.children, opts)}
          </strong>
        )

      case 'strike':
        return (
          <del
            key={idx}
            data-raw-start={node.rawStart}
            data-raw-end={node.rawEnd}
            className="line-through text-muted-foreground"
          >
            {renderNodes(node.children, opts)}
          </del>
        )
    }
  })
}

export function FormattedText({
  text,
  baseOffset = 0,
  isSuspended = false,
  interactive = true,
  compact = false,
  remById,
  onOpenConfig,
  onOpenReference,
}: FormattedTextProps) {
  const nodes = parseInlineMarkdown(text, 0, baseOffset)
  return (
    <>
      {renderNodes(nodes, {
        isSuspended,
        interactive,
        compact,
        remById,
        onOpenConfig,
        onOpenReference,
      })}
    </>
  )
}
