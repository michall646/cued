import { describe, expect, it } from 'vitest'
import { DEFAULT_AI_CONFIG } from '@/lib/ai/config'
import {
  buildRemByIdMap,
  collectSettingsChain,
  countRemSettingsOverrides,
  hasRemSettingsOverrides,
  isSettingsContainerRem,
  normalizeRemSettings,
  resolveAiSettingsForRem,
  resolveAiSettingsForScope,
  resolveEditorSettingsForRem,
  resolveSchedulerSettingsForRem,
  resolveStudySettingsForRem,
  summarizeRemSettingsOverrides,
} from '@/lib/remSettings'
import { DEFAULT_SETTINGS } from '@/lib/settingsStore'
import type { Rem, RemSettings } from '@/types/domain'

function makeRem(overrides: Partial<Rem> & { id: string }): Rem {
  return {
    parentId: null,
    orderKey: 'a0',
    type: 'document',
    content: overrides.id,
    portalTargetId: null,
    isPinned: false,
    collapsed: false,
    tags: [],
    createdAt: 1000,
    updatedHlc: '000000001-0000',
    deletedAt: null,
    ...overrides,
  }
}

describe('remSettings', () => {
  describe('normalizeRemSettings', () => {
    it('returns null for empty, invalid, or stripped payloads', () => {
      expect(normalizeRemSettings(null)).toBeNull()
      expect(normalizeRemSettings(undefined)).toBeNull()
      expect(normalizeRemSettings([])).toBeNull()
      expect(normalizeRemSettings({})).toBeNull()
      expect(
        normalizeRemSettings({
          scheduler: {},
          ai: { customInstructions: '   ' },
          study: {},
          editor: { editorFont: '' },
        }),
      ).toBeNull()
    })

    it('clamps numeric values and drops unknown enum values', () => {
      const normalized = normalizeRemSettings({
        scheduler: {
          requestRetention: 0.99,
          maximumInterval: -5,
          dailyNewLimit: 12000,
          dailyReviewLimit: 40.7,
          reviewOrder: 'invalid_order',
          leechThreshold: 500,
          learningSteps: '  1m, 10m  ',
          burySiblings: false,
        },
        ai: {
          responseLanguage: 'en',
          tutorStyle: 'unknown',
          customInstructions: '  Speak casually.  ',
          defaultCardGenStyle: 'cloze',
        },
        study: {
          typeAnswerMode: true,
        },
        editor: {
          editorMaxWidthPx: 200,
          density: 'compact',
          indentWidth: 'wide',
        },
      })

      expect(normalized).toEqual({
        scheduler: {
          requestRetention: 0.97,
          maximumInterval: 1,
          dailyNewLimit: 9999,
          dailyReviewLimit: 41,
          leechThreshold: 100,
          learningSteps: '1m, 10m',
          burySiblings: false,
        },
        ai: {
          responseLanguage: 'en',
          customInstructions: 'Speak casually.',
          defaultCardGenStyle: 'cloze',
        },
        study: {
          typeAnswerMode: true,
        },
        editor: {
          editorMaxWidthPx: 520,
          density: 'compact',
          indentWidth: 'wide',
        },
      })
    })

    it('preserves 0 for editorMaxWidthPx (full width)', () => {
      expect(normalizeRemSettings({ editor: { editorMaxWidthPx: 0 } })).toEqual({
        editor: { editorMaxWidthPx: 0 },
      })
    })
  })

  describe('container & counts', () => {
    it('identifies folder and document containers only when active', () => {
      expect(isSettingsContainerRem(makeRem({ id: 'f', type: 'folder' }))).toBe(true)
      expect(isSettingsContainerRem(makeRem({ id: 'd', type: 'document' }))).toBe(true)
      expect(isSettingsContainerRem(makeRem({ id: 'b', type: 'bullet' }))).toBe(false)
      expect(
        isSettingsContainerRem(
          makeRem({ id: 'del', type: 'folder', deletedAt: 123 }),
        ),
      ).toBe(false)
    })

    it('counts overrides across sections', () => {
      const settings: RemSettings = {
        scheduler: { requestRetention: 0.94, dailyNewLimit: 10 },
        ai: { responseLanguage: 'en' },
        study: { typeAnswerMode: true },
        editor: { density: 'compact', bulletDots: 'always' },
      }
      expect(countRemSettingsOverrides(settings)).toEqual({
        total: 6,
        scheduler: 2,
        ai: 1,
        study: 1,
        editor: 2,
      })

      const folder = makeRem({ id: 'f', type: 'folder', settings })
      const bullet = makeRem({ id: 'b', type: 'bullet', settings })
      expect(hasRemSettingsOverrides(folder)).toBe(true)
      expect(hasRemSettingsOverrides(bullet)).toBe(false)
    })
  })

  describe('hierarchical inheritance and provenance', () => {
    const rootFolder = makeRem({
      id: 'english-folder',
      type: 'folder',
      content: 'English',
      settings: {
        ai: {
          responseLanguage: 'en',
          tutorStyle: 'concise',
          customInstructions: 'Always show IPA pronunciation.',
        },
        scheduler: {
          requestRetention: 0.93,
          dailyNewLimit: 15,
        },
        study: { typeAnswerMode: true },
        editor: { density: 'large' },
      },
    })

    const subFolder = makeRem({
      id: 'grammar-folder',
      parentId: 'english-folder',
      type: 'folder',
      content: 'Grammar',
      settings: {
        scheduler: {
          requestRetention: 0.95,
        },
      },
    })

    const doc = makeRem({
      id: 'german-loanwords-doc',
      parentId: 'grammar-folder',
      type: 'document',
      content: 'German Loanwords',
      settings: {
        ai: {
          responseLanguage: 'de',
        },
        editor: {
          bulletDots: 'always',
        },
      },
    })

    const bullet = makeRem({
      id: 'card-bullet',
      parentId: 'german-loanwords-doc',
      type: 'bullet',
      content: 'Schadenfreude :: pleasure from another misfortune',
    })

    const allRems = [rootFolder, subFolder, doc, bullet]

    it('collects root-to-target container chain including from a bullet', () => {
      const chain = collectSettingsChain(allRems, 'card-bullet')
      expect(chain.map((r) => r.id)).toEqual([
        'english-folder',
        'grammar-folder',
        'german-loanwords-doc',
      ])
    })

    it('inherits Polish global default normally, English in English folder, and German in override doc', () => {
      const globalAi = { ...DEFAULT_AI_CONFIG, responseLanguage: 'pl' as const }

      const globalRes = resolveAiSettingsForRem(allRems, null, globalAi)
      expect(globalRes.config.responseLanguage).toBe('pl')
      expect(globalRes.sources.responseLanguage.kind).toBe('global')

      const englishSubRes = resolveAiSettingsForRem(
        allRems,
        'grammar-folder',
        globalAi,
      )
      expect(englishSubRes.config.responseLanguage).toBe('en')
      expect(englishSubRes.config.tutorStyle).toBe('concise')
      expect(englishSubRes.customInstructions).toBe(
        'Always show IPA pronunciation.',
      )
      expect(englishSubRes.sources.responseLanguage).toEqual({
        kind: 'ancestor',
        remId: 'english-folder',
        remTitle: 'English',
        remType: 'folder',
      })

      const docBulletRes = resolveAiSettingsForRem(
        allRems,
        'card-bullet',
        globalAi,
      )
      expect(docBulletRes.config.responseLanguage).toBe('de')
      expect(docBulletRes.config.tutorStyle).toBe('concise')
      expect(docBulletRes.sources.responseLanguage).toEqual({
        kind: 'ancestor',
        remId: 'german-loanwords-doc',
        remTitle: 'German Loanwords',
        remType: 'document',
      })

      const docSelfRes = resolveAiSettingsForRem(
        allRems,
        'german-loanwords-doc',
        globalAi,
      )
      expect(docSelfRes.sources.responseLanguage.kind).toBe('self')
      expect(docSelfRes.sources.tutorStyle.kind).toBe('ancestor')
      expect(docSelfRes.selfOverrideCount).toBe(1)
      expect(docSelfRes.inheritedOverrideCount).toBe(2)
    })

    it('resolves scheduler, study, and editor settings with provenance', () => {
      const sched = resolveSchedulerSettingsForRem(
        allRems,
        'german-loanwords-doc',
        DEFAULT_SETTINGS.scheduler,
      )
      expect(sched.settings.requestRetention).toBe(0.95)
      expect(sched.settings.dailyNewLimit).toBe(15)
      expect(sched.settings.burySiblings).toBe(true)
      expect(sched.sources.requestRetention).toMatchObject({
        kind: 'ancestor',
        remId: 'grammar-folder',
      })
      expect(sched.sources.dailyNewLimit).toMatchObject({
        kind: 'ancestor',
        remId: 'english-folder',
      })
      expect(sched.sources.burySiblings.kind).toBe('global')

      const study = resolveStudySettingsForRem(
        allRems,
        'german-loanwords-doc',
        false,
      )
      expect(study.settings.typeAnswerMode).toBe(true)
      expect(study.sources.typeAnswerMode).toMatchObject({
        kind: 'ancestor',
        remId: 'english-folder',
      })

      const editor = resolveEditorSettingsForRem(
        allRems,
        'german-loanwords-doc',
        DEFAULT_SETTINGS.appearance,
      )
      expect(editor.settings.density).toBe('large')
      expect(editor.settings.bulletDots).toBe('always')
      expect(editor.sources.density.kind).toBe('ancestor')
      expect(editor.sources.bulletDots.kind).toBe('self')
    })

    it('resolves AI settings for multi-rem scope via LCA', () => {
      const siblingDoc = makeRem({
        id: 'vocab-doc',
        parentId: 'english-folder',
        type: 'document',
        content: 'Vocab',
      })
      const otherFolder = makeRem({
        id: 'bio-folder',
        type: 'folder',
        content: 'Biology',
      })
      const rems = [...allRems, siblingDoc, otherFolder]
      const globalAi = { ...DEFAULT_AI_CONFIG, responseLanguage: 'pl' as const }

      // Two docs inside English folder share english-folder as LCA
      const shared = resolveAiSettingsForScope(
        rems,
        ['german-loanwords-doc', 'vocab-doc'],
        globalAi,
      )
      expect(shared.config.responseLanguage).toBe('en')

      // Two docs across unrelated root folders fall back to global
      const disjoint = resolveAiSettingsForScope(
        rems,
        ['vocab-doc', 'bio-folder'],
        globalAi,
      )
      expect(disjoint.config.responseLanguage).toBe('pl')
    })

    it('handles cycles and deleted ancestors safely', () => {
      const a = makeRem({
        id: 'a',
        parentId: 'b',
        type: 'folder',
        settings: { ai: { responseLanguage: 'fr' } },
      })
      const b = makeRem({
        id: 'b',
        parentId: 'a',
        type: 'folder',
      })
      const deletedParent = makeRem({
        id: 'del-parent',
        type: 'folder',
        deletedAt: 500,
        settings: { ai: { responseLanguage: 'es' } },
      })
      const childOfDeleted = makeRem({
        id: 'child',
        parentId: 'del-parent',
        type: 'document',
      })

      const cycleChain = collectSettingsChain([a, b], 'a')
      expect(cycleChain.length).toBe(2)

      const map = buildRemByIdMap([deletedParent, childOfDeleted])
      expect(map.has('del-parent')).toBe(false)
      const res = resolveAiSettingsForRem(
        [deletedParent, childOfDeleted],
        'child',
        DEFAULT_AI_CONFIG,
      )
      expect(res.config.responseLanguage).toBe('auto')
    })

    it('builds summary chips capped at 3 + overflow count', () => {
      const globalSettings = { ...DEFAULT_SETTINGS, language: 'pl' as const }
      const chips = summarizeRemSettingsOverrides(
        doc,
        allRems,
        globalSettings,
        DEFAULT_AI_CONFIG,
      )
      expect(chips.length).toBe(4)
      expect(chips[0]).toBe('AI: Deutsch')
      expect(chips[3]).toMatch(/^\+\d+ more$/)
    })
  })
})
