import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { WikiLinkView } from '@/components/editor/NodeViews'
import { parseWikiLinkTarget } from '@/lib/referenceParser'

export const WikiLinkNode = Node.create({
  name: 'wikiLink',
  inline: true,
  group: 'inline',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      targetId: {
        default: null,
        parseHTML: (el) =>
          (el as HTMLElement).getAttribute('data-target-id') || null,
        renderHTML: (attrs) =>
          attrs.targetId
            ? { 'data-target-id': String(attrs.targetId) }
            : {},
      },
      title: {
        default: '',
        parseHTML: (el) => (el as HTMLElement).getAttribute('data-title') ?? '',
        renderHTML: (attrs) => ({
          'data-title': String(attrs.title ?? ''),
        }),
      },
      alias: {
        default: null,
        parseHTML: (el) =>
          (el as HTMLElement).getAttribute('data-alias') || null,
        renderHTML: (attrs) =>
          attrs.alias ? { 'data-alias': String(attrs.alias) } : {},
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-wiki-link]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-wiki-link': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(WikiLinkView, {
      as: 'span',
      className: 'inline',
    })
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\[\[([^\]]+)\]\]$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name === 'codeBlock') return null
          const parsed = parseWikiLinkTarget(match[1])
          if (!parsed.targetId && !parsed.title) return null
          state.tr.replaceWith(
            range.from,
            range.to,
            this.type.create({
              targetId: parsed.targetId,
              title: parsed.title,
              alias: parsed.alias,
            }),
          )
        },
      }),
    ]
  },
})
