import type {
  CardOcclusionMeta,
  CardTableMeta,
  CardType,
  CardDirection,
  HighlightColor,
  ImageOcclusionData,
  RemColor,
  RemCover,
  RemTableData,
  RemType,
  SerializedMediaAsset,
  StructuredCardItem,
} from '@/types/domain'

export interface ShareRem {
  id: string
  parentId: string | null
  orderKey: string
  type: RemType
  content: string
  portalTargetId: string | null
  collapsed: boolean
  tags: string[]
  icon?: string | null
  iconColor?: RemColor | null
  cover?: RemCover | null
  highlightColor?: HighlightColor | null
  deckDisabled?: boolean
  occlusion?: ImageOcclusionData | null
  table?: RemTableData | null
}

export interface ShareCard {
  id: string
  remId: string
  cardType: CardType
  direction: CardDirection
  clozeIndex: number | null
  prompt: string
  answer: string
  stableKey?: string | null
  items?: StructuredCardItem[] | null
  occlusion?: CardOcclusionMeta | null
  tableMeta?: CardTableMeta | null
}

export interface SharePayload {
  app: 'openCard'
  kind: 'share'
  version: 1
  createdAt: number
  rootRemId: string
  rootType: 'document' | 'folder'
  title: string
  rems: ShareRem[]
  cards: ShareCard[]
  mediaAssets?: SerializedMediaAsset[]
}

export interface GitHubShareConfig {
  owner: string
  repo: string
  branch: string
  directory: string
  token: string
  reuseSyncToken: boolean
}

export type ShareLinkTarget =
  | { transport: 'inline'; data: string }
  | {
      transport: 'github'
      owner: string
      repo: string
      branch: string
      directory: string
      shareId: string
      key: string
    }
  | { transport: 'url'; url: string; key: string }

export interface ShareImportResult {
  rootRemId: string
  title: string
  remCount: number
  cardCount: number
  mediaCount: number
}
