import { create } from 'zustand'

import { ApiError } from '@/lib/errors'
import { call } from '@/lib/invoke'
import type {
  Example,
  Image,
  Model,
  NewExample,
  NewModel,
  NewPrompt,
  NewWorkspace,
  Prompt,
  Snapshot,
  Tag,
  UpdateExample,
  UpdateImage,
  UpdateModel,
  UpdatePrompt,
  UpdateTag,
  UpdateWorkspace,
  Workspace,
} from '@/lib/models'

type Collections = Pick<
  Snapshot,
  'prompts' | 'tags' | 'examples' | 'images' | 'workspaces' | 'models'
>

export interface PromptApi {
  create: (prompt: NewPrompt) => Promise<Prompt>
  update: (prompt: UpdatePrompt) => Promise<Prompt>
  updateMany: (prompts: UpdatePrompt[]) => Promise<Prompt[]>
  delete: (id: string) => Promise<Snapshot>
  deleteMany: (ids: string[]) => Promise<Snapshot>
}

export interface TagApi {
  create: (text: string) => Promise<Tag>
  update: (tag: UpdateTag) => Promise<Tag>
  delete: (id: string) => Promise<Snapshot>
}

export interface ExampleApi {
  create: (example: NewExample) => Promise<Example>
  update: (example: UpdateExample) => Promise<Example>
  delete: (id: string) => Promise<Snapshot>
  deleteMany: (ids: string[]) => Promise<Snapshot>
}

export interface ImageApi {
  create: (path: string) => Promise<Image>
  createFromDataUrl: (dataUrl: string) => Promise<Image>
  update: (image: UpdateImage) => Promise<Image>
  delete: (id: string) => Promise<Snapshot>
  save: (id: string, dest: string) => Promise<boolean>
}

export interface ModelApi {
  create: (model: NewModel) => Promise<Model>
  update: (model: UpdateModel) => Promise<Model>
  delete: (id: string) => Promise<Snapshot>
}

export interface WorkspaceApi {
  create: (workspace: NewWorkspace) => Promise<Workspace>
  update: (workspace: UpdateWorkspace) => Promise<Workspace>
  delete: (id: string) => Promise<Snapshot>
}

interface DataState extends Collections {
  loaded: boolean
  loading: boolean
  error: string | null
  firstRun: boolean
  dataDir: string
  dataDirOverride: string | null
  initialize: () => Promise<void>
  setDataDir: (path: string) => Promise<void>
  useDefaultDataDir: () => Promise<void>
  prompt: PromptApi
  tag: TagApi
  example: ExampleApi
  image: ImageApi
  workspace: WorkspaceApi
  model: ModelApi
}

function collectionsOf(snapshot: Snapshot): Collections {
  return {
    prompts: snapshot.prompts,
    tags: snapshot.tags,
    examples: snapshot.examples,
    images: snapshot.images,
    workspaces: snapshot.workspaces,
    models: snapshot.models,
  }
}

function mergeById<T extends { id: string }>(items: T[], updates: T[]): T[] {
  if (updates.length === 0) {
    return items
  }
  const map = new Map(updates.map((item) => [item.id, item]))
  return items.map((item) => map.get(item.id) ?? item)
}

function single<T>(items: T[], message: string): T {
  const [item] = items
  if (item === undefined) {
    throw new ApiError('STORE_ERROR', message)
  }
  return item
}

/** Unique prompt texts, derived from the live prompt list. */
export function promptTextSet(prompts: Prompt[]): Set<string> {
  return new Set(prompts.map((prompt) => prompt.text))
}

export const useDataStore = create<DataState>((set) => ({
  loaded: false,
  loading: false,
  error: null,
  firstRun: false,
  dataDir: '',
  dataDirOverride: null,
  prompts: [],
  tags: [],
  examples: [],
  images: [],
  workspaces: [],
  models: [],

  initialize: async () => {
    set({ loading: true, error: null })
    try {
      const snapshot = await call<Snapshot>('get_snapshot')
      set({
        ...collectionsOf(snapshot),
        dataDir: snapshot.dataDir,
        dataDirOverride: snapshot.dataDirOverride,
        firstRun: snapshot.firstRun,
        loaded: true,
        loading: false,
      })
    } catch (error) {
      set({ error: ApiError.from(error).message, loading: false })
    }
  },

  setDataDir: async (path) => {
    const snapshot = await call<Snapshot>('set_data_dir', { path })
    set({
      ...collectionsOf(snapshot),
      dataDir: snapshot.dataDir,
      dataDirOverride: snapshot.dataDirOverride,
      firstRun: snapshot.firstRun,
    })
  },

  useDefaultDataDir: async () => {
    const snapshot = await call<Snapshot>('use_default_data_dir')
    set({
      ...collectionsOf(snapshot),
      dataDir: snapshot.dataDir,
      dataDirOverride: snapshot.dataDirOverride,
      firstRun: snapshot.firstRun,
    })
  },

  prompt: {
    create: async (prompt) => {
      const created = single(
        await call<Prompt[]>('create_prompts', { prompts: [prompt] }),
        '创建提示词失败',
      )
      set((state) => ({ prompts: [...state.prompts, created] }))
      return created
    },
    update: async (prompt) => {
      const updated = single(
        await call<Prompt[]>('update_prompts', { prompts: [prompt] }),
        '更新提示词失败',
      )
      set((state) => ({ prompts: mergeById(state.prompts, [updated]) }))
      return updated
    },
    updateMany: async (prompts) => {
      const updated = await call<Prompt[]>('update_prompts', { prompts })
      set((state) => ({ prompts: mergeById(state.prompts, updated) }))
      return updated
    },
    delete: async (id) => {
      const snapshot = await call<Snapshot>('delete_prompts', { ids: [id] })
      set(collectionsOf(snapshot))
      return snapshot
    },
    deleteMany: async (ids) => {
      const snapshot = await call<Snapshot>('delete_prompts', { ids })
      set(collectionsOf(snapshot))
      return snapshot
    },
  },

  tag: {
    create: async (text) => {
      const created = single(await call<Tag[]>('create_tags', { tags: [text] }), '创建标签失败')
      set((state) => ({ tags: [...state.tags, created] }))
      return created
    },
    update: async (tag) => {
      const updated = single(await call<Tag[]>('update_tags', { tags: [tag] }), '更新标签失败')
      set((state) => ({ tags: mergeById(state.tags, [updated]) }))
      return updated
    },
    delete: async (id) => {
      const snapshot = await call<Snapshot>('delete_tags', { ids: [id] })
      set(collectionsOf(snapshot))
      return snapshot
    },
  },

  example: {
    create: async (example) => {
      const created = single(
        await call<Example[]>('create_examples', { examples: [example] }),
        '创建示例失败',
      )
      set((state) => ({ examples: [...state.examples, created] }))
      return created
    },
    update: async (example) => {
      const updated = single(
        await call<Example[]>('update_examples', { examples: [example] }),
        '更新示例失败',
      )
      set((state) => ({ examples: mergeById(state.examples, [updated]) }))
      return updated
    },
    delete: async (id) => {
      const snapshot = await call<Snapshot>('delete_examples', { ids: [id] })
      set(collectionsOf(snapshot))
      return snapshot
    },
    deleteMany: async (ids) => {
      const snapshot = await call<Snapshot>('delete_examples', { ids })
      set(collectionsOf(snapshot))
      return snapshot
    },
  },

  image: {
    create: async (path) => {
      const written = await call<Image[]>('create_images', { paths: [path] })
      const created = written[0]
      if (created === undefined) {
        throw new ApiError('INVALID_PARAM', '添加图片失败，请检查路径或格式是否正确')
      }
      set((state) => ({ images: [...state.images, created] }))
      return created
    },
    createFromDataUrl: async (dataUrl) => {
      const created = await call<Image>('create_image_data_url', { dataUrl })
      set((state) => ({ images: [...state.images, created] }))
      return created
    },
    update: async (image) => {
      const updated = single(
        await call<Image[]>('update_images', { images: [image] }),
        '更新图片失败',
      )
      set((state) => ({ images: mergeById(state.images, [updated]) }))
      return updated
    },
    delete: async (id) => {
      const snapshot = await call<Snapshot>('delete_images', { ids: [id] })
      set(collectionsOf(snapshot))
      return snapshot
    },
    save: (id, dest) => call<boolean>('save_image', { id, dest }),
  },

  model: {
    create: async (model) => {
      const created = single(
        await call<Model[]>('create_models', { models: [model] }),
        '创建模型失败',
      )
      set((state) => ({ models: [...state.models, created] }))
      return created
    },
    update: async (model) => {
      const updated = single(
        await call<Model[]>('update_models', { models: [model] }),
        '更新模型失败',
      )
      set((state) => ({ models: mergeById(state.models, [updated]) }))
      return updated
    },
    delete: async (id) => {
      const snapshot = await call<Snapshot>('delete_models', { ids: [id] })
      set(collectionsOf(snapshot))
      return snapshot
    },
  },

  workspace: {
    create: async (workspace) => {
      const created = single(
        await call<Workspace[]>('create_workspaces', { workspaces: [workspace] }),
        '创建工作区失败',
      )
      set((state) => ({ workspaces: [...state.workspaces, created] }))
      return created
    },
    update: async (workspace) => {
      const updated = single(
        await call<Workspace[]>('update_workspaces', { workspaces: [workspace] }),
        '更新工作区失败',
      )
      set((state) => ({ workspaces: mergeById(state.workspaces, [updated]) }))
      return updated
    },
    delete: async (id) => {
      const snapshot = await call<Snapshot>('delete_workspaces', { ids: [id] })
      set(collectionsOf(snapshot))
      return snapshot
    },
  },
}))
