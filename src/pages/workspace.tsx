import { Search, Tags } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { Combobox } from '@/components/combobox'
import { MultiSelect } from '@/components/multi-select'
import { Navigator } from '@/components/navigator'
import { TagCollection } from '@/components/tag-collection'
import type { TagCollectionHandle } from '@/components/tag-collection'
import { TagEditor } from '@/components/tag-editor'
import { TagList } from '@/components/tag-list'
import type { TagListHandle } from '@/components/tag-list'
import { WorkspaceEditor } from '@/components/workspace-editor'
import type { WorkspaceEditorHandle } from '@/components/workspace-editor'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { UNCATEGORIZED, UNCATEGORIZED_LABEL } from '@/lib/models'
import type { Prompt } from '@/lib/models'
import {
  isGroupPromptTag,
  isLoraPromptTag,
  isMonoPromptTag,
  isSpecialPromptTag,
} from '@/lib/prompt-tag'
import type { PromptTag } from '@/lib/prompt-tag'
import { useDataStore } from '@/store/data'

export function Workspace({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const workspace = useDataStore((state) =>
    state.workspaces.find((item) => item.id === workspaceId),
  )
  const tags = useDataStore((state) => state.tags)
  const prompts = useDataStore((state) => state.prompts)

  const [selectedTagId, setSelectedTagId] = useState<string>(UNCATEGORIZED)
  const [tagDialogOpen, setTagDialogOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameText, setRenameText] = useState('')

  const tagListRef = useRef<TagListHandle | null>(null)
  const tagCollectionRef = useRef<TagCollectionHandle | null>(null)
  const editorRef = useRef<WorkspaceEditorHandle | null>(null)

  useEffect(() => {
    if (!workspace) {
      toast.error('工作区不存在或已被删除')
      navigate('/workspaces')
    }
  }, [workspace, navigate])

  useEffect(() => {
    if (!location.pathname.startsWith('/workspace/')) {
      return
    }
    const handler = (event: KeyboardEvent) => {
      if (!event.ctrlKey) {
        return
      }
      if (event.key === 'z' && !event.shiftKey) {
        event.preventDefault()
        editorRef.current?.undo()
      } else if (event.key === 'y') {
        event.preventDefault()
        editorRef.current?.redo()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [location.pathname])

  const tagIds = useMemo(() => workspace?.tagIds ?? [], [workspace?.tagIds])

  const workspaceTags = useMemo(
    () =>
      tagIds
        .map((id) =>
          id === UNCATEGORIZED
            ? { id: UNCATEGORIZED, text: UNCATEGORIZED_LABEL }
            : (() => {
                const tag = tags.find((item) => item.id === id)
                return tag ? { id: tag.id, text: tag.text } : null
              })(),
        )
        .filter((tag): tag is { id: string; text: string } => tag !== null),
    [tagIds, tags],
  )

  const selectedTag = useMemo(
    () =>
      tags.find((tag) => tag.id === selectedTagId) ?? {
        id: UNCATEGORIZED,
        text: UNCATEGORIZED_LABEL,
      },
    [tags, selectedTagId],
  )

  const tagOptions = useMemo(
    () => [
      { value: UNCATEGORIZED, label: UNCATEGORIZED_LABEL },
      ...tags.map((tag) => ({ value: tag.id, label: tag.text })),
    ],
    [tags],
  )

  const searchPromptOptions = useMemo(() => {
    const seen = new Set<string>()
    const options: { value: string; label: string; description?: string }[] = []
    for (const prompt of prompts) {
      const key = prompt.text + prompt.translation
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      options.push({
        value: prompt.text,
        label: prompt.text,
        description: prompt.translation || undefined,
      })
    }
    return options
  }, [prompts])

  const usedPromptIds = useMemo(() => {
    if (!workspace) {
      return []
    }
    const ids = new Set<string>()
    const collect = (promptTag: PromptTag) => {
      const texts: string[] = []
      if (isGroupPromptTag(promptTag)) {
        texts.push(...promptTag.subTags.map((sub) => sub.text))
      } else if (
        isMonoPromptTag(promptTag) ||
        isLoraPromptTag(promptTag) ||
        isSpecialPromptTag(promptTag)
      ) {
        texts.push(promptTag.text)
      }
      for (const prompt of prompts) {
        if (texts.includes(prompt.text)) {
          ids.add(prompt.id)
        }
      }
    }
    for (const promptTag of workspace.positive as PromptTag[]) {
      collect(promptTag)
    }
    for (const promptTag of workspace.negative as PromptTag[]) {
      collect(promptTag)
    }
    return [...ids]
  }, [workspace, prompts])

  const usedTagIds = useMemo(() => {
    const ids = new Set<string>()
    for (const prompt of prompts) {
      if (usedPromptIds.includes(prompt.id)) {
        for (const id of prompt.tagIds) {
          ids.add(id)
        }
      }
    }
    return [...ids]
  }, [prompts, usedPromptIds])

  const allTagIds = useMemo(() => tags.map((tag) => tag.id), [tags])
  const allSelected = allTagIds.length > 0 && allTagIds.every((id) => tagIds.includes(id))
  const usedSelected = usedTagIds.length > 0 && usedTagIds.every((id) => tagIds.includes(id))
  const indeterminate = tagIds.some((id) => usedTagIds.includes(id))

  const setTagIds = (next: string[]) => {
    if (!workspace) {
      return
    }
    const current = workspace.tagIds
    const added = next.filter((id) => !current.includes(id))
    const removed = current.filter((id) => !next.includes(id))
    const merged = added.length > 0 && removed.length === 0 ? [...added, ...current] : next
    void useDataStore.getState().workspace.update({ id: workspace.id, tagIds: merged })
  }

  const closeTag = (tagId: string) => {
    if (!workspace) {
      return
    }
    void useDataStore
      .getState()
      .workspace.update({
        id: workspace.id,
        tagIds: workspace.tagIds.filter((id) => id !== tagId),
      })
  }

  const findPromptAndScroll = async (text: string) => {
    if (!workspace) {
      return
    }
    const scrollTo = (tagId: string) => {
      setSelectedTagId(tagId)
      window.setTimeout(() => {
        tagListRef.current?.scrollTagIntoView(tagId)
        tagCollectionRef.current?.scrollPromptIntoView(text)
      }, 0)
    }

    for (const tag of workspaceTags) {
      const matched = prompts.some(
        (prompt) => prompt.text === text && prompt.tagIds.includes(tag.id),
      )
      if (matched) {
        scrollTo(tag.id)
        return
      }
    }

    for (const tag of tags) {
      if (tagIds.includes(tag.id)) {
        continue
      }
      const matched = prompts.some(
        (prompt) => prompt.text === text && prompt.tagIds.includes(tag.id),
      )
      if (matched) {
        await useDataStore.getState().workspace.update({
          id: workspace.id,
          tagIds: [tag.id, ...workspace.tagIds],
        })
        scrollTo(tag.id)
        return
      }
    }

    const uncategorizedMatch = prompts.some(
      (prompt) => prompt.text === text && prompt.tagIds.length === 0,
    )
    if (uncategorizedMatch) {
      if (!workspace.tagIds.includes(UNCATEGORIZED)) {
        await useDataStore.getState().workspace.update({
          id: workspace.id,
          tagIds: [UNCATEGORIZED, ...workspace.tagIds],
        })
      }
      scrollTo(UNCATEGORIZED)
    }
  }

  const findTag = (tagId: string) => {
    setSelectedTagId(tagId)
    window.setTimeout(() => tagListRef.current?.scrollTagIntoView(tagId), 0)
  }

  const confirmRename = async () => {
    if (!workspace) {
      return
    }
    const name = renameText.trim()
    if (name.length === 0) {
      toast.warning('工作区名称不能为空')
      return
    }
    await useDataStore.getState().workspace.update({ id: workspace.id, name })
    setRenameOpen(false)
  }

  const addToWorkspace = (prompt: Prompt) => {
    editorRef.current?.addPromptTag(prompt)
  }

  if (!workspace) {
    return null
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <Navigator>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <button
            type="button"
            className="rounded px-1 py-0.5 hover:text-foreground"
            onClick={() => navigate('/workspaces')}
          >
            工作区
          </button>
          <span>/</span>
          <button
            type="button"
            className="max-w-40 truncate rounded px-1 py-0.5 font-medium text-foreground hover:bg-accent"
            onClick={() => {
              setRenameText(workspace.name)
              setRenameOpen(true)
            }}
          >
            {workspace.name || '未命名'}
          </button>
        </div>

        <Button
          variant="outline"
          size="icon-sm"
          aria-label="管理标签"
          onClick={() => setTagDialogOpen(true)}
        >
          <Tags />
        </Button>

        <Combobox
          className="w-48"
          options={searchPromptOptions}
          onSelect={(value) => void findPromptAndScroll(value)}
          placeholder="查找提示词"
          searchPlaceholder="搜索提示词…"
          icon={<Search />}
        />

        <Combobox
          className="w-40"
          options={workspaceTags.map((tag) => ({ value: tag.id, label: tag.text }))}
          onSelect={(value) => findTag(value)}
          placeholder="查找标签"
          searchPlaceholder="搜索标签…"
        />

        <MultiSelect
          className="w-56"
          options={tagOptions}
          value={tagIds}
          onChange={setTagIds}
          placeholder="选择标签"
          searchPlaceholder="搜索标签…"
          header={
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1 text-[11px]">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) => setTagIds(checked ? allTagIds : [])}
                />
                全选
              </label>
              <label className="flex items-center gap-1 text-[11px]">
                <Checkbox
                  checked={usedSelected}
                  indeterminate={indeterminate}
                  onCheckedChange={(checked) => setTagIds(checked ? usedTagIds : [])}
                />
                已使用
              </label>
            </div>
          }
        />
      </Navigator>

      <div className="flex min-h-0 flex-1 gap-1.5 overflow-hidden">
        <div className="h-full min-h-0 w-48 shrink-0 overflow-hidden">
          <TagList
            ref={tagListRef}
            tagIds={tagIds}
            selectedId={selectedTagId}
            onSelect={setSelectedTagId}
            onClose={closeTag}
            onReorder={(next) => {
              if (!workspace) {
                return
              }
              void useDataStore.getState().workspace.update({ id: workspace.id, tagIds: next })
            }}
          />
        </div>
        <div className="h-full min-h-0 min-w-0 flex-1 overflow-hidden">
          <TagCollection
            ref={tagCollectionRef}
            tag={selectedTag}
            usedPromptIds={usedPromptIds}
            onAddToWorkspace={addToWorkspace}
          />
        </div>
      </div>

      <WorkspaceEditor
        ref={editorRef}
        workspaceId={workspaceId}
        onSelectPrompt={(promptId) => tagCollectionRef.current?.selectPrompt(promptId)}
      />

      <Dialog open={tagDialogOpen} onOpenChange={setTagDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>标签管理</DialogTitle>
          </DialogHeader>
          <TagEditor />
        </DialogContent>
      </Dialog>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>编辑工作区名称</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={renameText}
            placeholder="请输入工作区名称"
            onChange={(event) => setRenameText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void confirmRename()
              }
            }}
          />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRenameOpen(false)}>
              取消
            </Button>
            <Button size="sm" onClick={() => void confirmRename()}>
              确认
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
