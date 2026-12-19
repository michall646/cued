import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { BulletTodoView } from '@/components/editor/NodeViews'
import {
  normalizeTodoStatus,
  todoStatusFromMarker,
} from '@/lib/markdownParser'

export const BulletTodoNode = Node.create({
  name: 'bulletTodo',
  group: 'blockContent',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      status: {
        default: 'todo',
        parseHTML: (el) => {
          const htmlEl = el as HTMLElement
          return normalizeTodoStatus(
            htmlEl.getAttribute('data-todo-status'),
            htmlEl.getAttribute('data-checked') === 'true',
          )
        },
        renderHTML: (attrs) => {
          const status = normalizeTodoStatus(attrs.status, attrs.checked)
          return {
            'data-todo-status': status,
            'data-checked': String(status === 'done'),
          }
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-bullet-todo]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-bullet-todo': '' }),
      0,
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(BulletTodoView)
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^(?:[-*+]\s*)?\[([ xX/-]?)\]\s$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name !== 'paragraph') return null
          const status = todoStatusFromMarker(match[1])
          const blockPos = $from.before($from.depth)
          const tr = state.tr
          tr.setNodeMarkup(blockPos, this.type, { status })
          tr.delete(range.from, range.to)
        },
      }),
    ]
  },
})
