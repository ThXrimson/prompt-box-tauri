export type PromptKind = 'normal' | 'special' | 'lora'

export interface Prompt {
  id: string
  text: string
  translation: string
  description: string
  source: string
  kind: PromptKind
  relatedTexts: string[]
  baseModels: string[]
  tagIds: string[]
  exampleIds: string[]
  rate: number
  createTime: number
  updateTime: number
}

export interface NewPrompt {
  text: string
  translation?: string
  description?: string
  source?: string
  kind?: PromptKind
  relatedTexts?: string[]
  baseModels?: string[]
  tagIds?: string[]
  exampleIds?: string[]
  rate?: number
}

export interface UpdatePrompt {
  id: string
  text?: string
  translation?: string
  description?: string
  source?: string
  kind?: PromptKind
  relatedTexts?: string[]
  baseModels?: string[]
  tagIds?: string[]
  exampleIds?: string[]
  rate?: number
}

export interface Model {
  id: string
  name: string
  source: string
  tags: string[]
  exampleIds: string[]
  inferenceParams: string
  createTime: number
  updateTime: number
}

export interface NewModel {
  name: string
  source?: string
  tags?: string[]
  exampleIds?: string[]
  inferenceParams?: string
}

export interface UpdateModel {
  id: string
  name?: string
  source?: string
  tags?: string[]
  exampleIds?: string[]
  inferenceParams?: string
}

export interface Tag {
  id: string
  text: string
  createTime: number
  updateTime: number
}

export interface UpdateTag {
  id: string
  text?: string
}

export interface Example {
  id: string
  positive: string
  negative: string
  extra: string
  imageIds: string[]
  createTime: number
  updateTime: number
}

export interface NewExample {
  positive?: string
  negative?: string
  extra?: string
  imageIds?: string[]
}

export interface UpdateExample {
  id: string
  positive?: string
  negative?: string
  extra?: string
  imageIds?: string[]
}

export interface Image {
  id: string
  fileName: string
  createTime: number
  updateTime: number
}

export interface UpdateImage {
  id: string
  fileName?: string
}

export interface PngTextChunk {
  keyword: string
  text: string
}

export interface PngMetadata {
  fileName: string
  fileSize: number
  width: number
  height: number
  textChunks: PngTextChunk[]
}

export interface Workspace {
  id: string
  name: string
  positive: unknown[]
  negative: unknown[]
  tagIds: string[]
  createTime: number
  updateTime: number
}

export interface NewWorkspace {
  name?: string
  positive?: unknown[]
  negative?: unknown[]
  tagIds?: string[]
}

export interface UpdateWorkspace {
  id: string
  name?: string
  positive?: unknown[]
  negative?: unknown[]
  tagIds?: string[]
}

export interface Snapshot {
  prompts: Prompt[]
  tags: Tag[]
  examples: Example[]
  images: Image[]
  workspaces: Workspace[]
  models: Model[]
  dataDir: string
  dataDirOverride: string | null
  firstRun: boolean
}

export const UNCATEGORIZED = 'uncategorized'
export const UNCATEGORIZED_LABEL = '未分类'
