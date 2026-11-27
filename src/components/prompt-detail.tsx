import { openUrl } from '@tauri-apps/plugin-opener'
import { Copy, ExternalLink, Languages, Loader2, Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ExampleView } from '@/components/example-view'
import { ImageSourceDialog } from '@/components/image-source-dialog'
import { MultiSelect } from '@/components/multi-select'
import { Pagination } from '@/components/pagination'
import { Rate } from '@/components/rate'
import { Segmented } from '@/components/segmented'
import { TagInput } from '@/components/tag-input'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { copyText } from '@/lib/clipboard'
import { isCode } from '@/lib/errors'
import { getImageUrl } from '@/lib/image-url'
import { call } from '@/lib/invoke'
import type { Example, Prompt, PromptKind } from '@/lib/models'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

const KIND_OPTIONS: { label: string; value: PromptKind }[] = [
  { label: '普通', value: 'normal' },
  { label: 'LORA', value: 'lora' },
  { label: '特殊', value: 'special' },
]

const PAGE_SIZE = 10

function isValidUrl(value: string): boolean {
  if (value.trim().length === 0) {
    return false
  }
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function CopyButton({ value, label = '复制' }: { value: string; label?: string }) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      onClick={() => {
        if (value.trim().length === 0) {
          toast.warning('没有可复制的文本')
          return
        }
        void copyText(value)
      }}
    >
      <Copy />
    </Button>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[11px] font-medium tracking-wide text-muted-foreground">{children}</span>
  )
}

export function PromptDetail({ promptId, className }: { promptId: string; className?: string }) {
  const prompt = useDataStore((state) => state.prompts.find((item) => item.id === promptId))
  const navigate = useNavigate()

  useEffect(() => {
    if (!prompt) {
      toast.error('提示词不存在或已被删除')
      navigate('/prompt-collection')
    }
  }, [prompt, navigate])

  if (!prompt) {
    return null
  }
  return <PromptDetailBody prompt={prompt} className={className} />
}

function PromptDetailBody({ prompt, className }: { prompt: Prompt; className?: string }) {
  const prompts = useDataStore((state) => state.prompts)
  const tags = useDataStore((state) => state.tags)
  const examples = useDataStore((state) => state.examples)
  const images = useDataStore((state) => state.images)

  const [text, setText] = useState(prompt.text)
  const [translation, setTranslation] = useState(prompt.translation)
  const [description, setDescription] = useState(prompt.description)
  const [source, setSource] = useState(prompt.source)
  const [translating, setTranslating] = useState(false)
  const [candidateOpen, setCandidateOpen] = useState(false)
  const [candidatePage, setCandidatePage] = useState(1)
  const [imageTarget, setImageTarget] = useState<Example | null>(null)

  useEffect(() => setText(prompt.text), [prompt.text])
  useEffect(() => setTranslation(prompt.translation), [prompt.translation])
  useEffect(() => setDescription(prompt.description), [prompt.description])
  useEffect(() => setSource(prompt.source), [prompt.source])

  const tagOptions = useMemo(
    () => tags.map((tag) => ({ value: tag.id, label: tag.text })),
    [tags],
  )
  const tagMap = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags])
  const baseModelOptions = useMemo(() => {
    const models = new Set<string>()
    for (const item of prompts) {
      for (const model of item.baseModels) {
        models.add(model)
      }
    }
    return [...models]
      .sort((a, b) => a.localeCompare(b))
      .map((model) => ({ value: model, label: model }))
  }, [prompts])

  const linkedExamples = useMemo(
    () =>
      prompt.exampleIds
        .map((id) => examples.find((item) => item.id === id))
        .filter((item): item is Example => item !== undefined),
    [prompt.exampleIds, examples],
  )

  const candidates = useMemo(() => {
    const linked = new Set(prompt.exampleIds)
    return examples.filter((item) => !linked.has(item.id) && item.imageIds.length > 0)
  }, [examples, prompt.exampleIds])

  const pageCount = Math.max(1, Math.ceil(candidates.length / PAGE_SIZE))
  const visibleCandidates = candidates.slice(
    (candidatePage - 1) * PAGE_SIZE,
    candidatePage * PAGE_SIZE,
  )

  const update = async (patch: Record<string, unknown>) => {
    try {
      await useDataStore.getState().prompt.update({ id: prompt.id, ...patch })
      return true
    } catch (error) {
      if (isCode(error, 'EXISTS')) {
        toast.error('已存在同名的提示词')
      } else if (isCode(error, 'NOT_FOUND')) {
        toast.error('未找到对应的提示词')
      } else {
        toast.error('更新提示词失败')
      }
      return false
    }
  }

  const commitText = async () => {
    const next = text.trim()
    if (next === prompt.text) {
      setText(prompt.text)
      return
    }
    if (next.length === 0) {
      toast.warning('提示词不能为空')
      setText(prompt.text)
      return
    }
    if (!(await update({ text: next }))) {
      setText(prompt.text)
    }
  }

  const commitTranslation = async () => {
    if (translation === prompt.translation) {
      return
    }
    if (!(await update({ translation }))) {
      setTranslation(prompt.translation)
    }
  }

  const commitDescription = async () => {
    if (description === prompt.description) {
      return
    }
    if (!(await update({ description }))) {
      setDescription(prompt.description)
    }
  }

  const commitSource = async () => {
    const next = source.trim()
    if (next === prompt.source) {
      setSource(prompt.source)
      return
    }
    if (!(await update({ source: next }))) {
      setSource(prompt.source)
    }
  }

  const translate = async () => {
    if (translating) {
      return
    }
    setTranslating(true)
    try {
      const result = await call<string>('translate_by_deeplx', { text: prompt.text })
      setTranslation(result)
      await update({ translation: result })
    } catch (error) {
      if (isCode(error, 'TRANSLATE_TIMEOUT')) {
        toast.error('翻译超时，请稍后重试')
      } else if (isCode(error, 'TRANSLATE_SERVICE_ERROR')) {
        toast.error('翻译服务暂不可用')
      } else if (isCode(error, 'TRANSLATE_NETWORK_ERROR')) {
        toast.error('网络错误，请检查网络连接')
      } else {
        toast.error('翻译失败，请重试')
      }
    } finally {
      setTranslating(false)
    }
  }

  const changeTags = async (ids: string[]) => {
    await update({ tagIds: ids })
  }

  const changeBaseModels = async (models: string[]) => {
    await update({ baseModels: models })
  }

  const addBaseModel = async (query: string) => {
    const model = query.trim()
    if (model.length === 0 || prompt.baseModels.includes(model)) {
      return
    }
    await update({ baseModels: [...prompt.baseModels, model] })
  }

  const createTag = async (query: string) => {
    const ok = await confirm({
      title: `是否创建标签 ${query}？`,
      confirmText: '创建',
    })
    if (!ok) {
      return
    }
    try {
      const tag = await useDataStore.getState().tag.create(query)
      await update({ tagIds: [...prompt.tagIds, tag.id] })
    } catch (error) {
      toast.error(isCode(error, 'EXISTS') ? '标签已存在' : '创建标签失败')
    }
  }

  const addExample = async () => {
    try {
      const example = await useDataStore.getState().example.create({})
      await useDataStore.getState().prompt.update({
        id: prompt.id,
        exampleIds: [...prompt.exampleIds, example.id],
      })
      toast.success('添加示例成功')
    } catch {
      toast.error('添加示例失败')
    }
  }

  const addImageExample = async () => {
    try {
      const example = await useDataStore.getState().example.create({})
      await useDataStore.getState().prompt.update({
        id: prompt.id,
        exampleIds: [...prompt.exampleIds, example.id],
      })
      setImageTarget(example)
    } catch {
      toast.error('添加示例失败')
    }
  }

  const linkExisting = async (exampleId: string) => {
    const ok = await update({ exampleIds: [...prompt.exampleIds, exampleId] })
    if (ok) {
      toast.success('添加示例成功')
      setCandidateOpen(false)
    }
  }

  const sourceValid = isValidUrl(prompt.source)

  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-2', className)}>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-2">
        <Rate value={prompt.rate} onChange={(rate) => void update({ rate })} />

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>提示词</FieldLabel>
            <CopyButton value={prompt.text} />
            <Segmented
              className="ml-auto"
              ariaLabel="提示词类型"
              options={KIND_OPTIONS}
              value={prompt.kind}
              onChange={(kind) => void update({ kind })}
            />
          </div>
          <Input
            value={text}
            spellCheck={false}
            placeholder="请输入提示词"
            onChange={(event) => setText(event.target.value)}
            onBlur={() => void commitText()}
            className="h-7 text-xs"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>翻译</FieldLabel>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="使用 DeepLX 翻译"
              disabled={translating}
              onClick={() => void translate()}
            >
              {translating ? <Loader2 className="animate-spin" /> : <Languages />}
            </Button>
            <CopyButton value={prompt.translation} />
          </div>
          <Input
            value={translation}
            spellCheck={false}
            placeholder="请输入翻译"
            onChange={(event) => setTranslation(event.target.value)}
            onBlur={() => void commitTranslation()}
            className="h-7 text-xs"
          />
        </div>

        <div className="space-y-1">
          <FieldLabel>标签</FieldLabel>
          <MultiSelect
            options={tagOptions}
            value={prompt.tagIds.filter((id) => tagMap.has(id))}
            onChange={(ids) => void changeTags(ids)}
            placeholder="请选择或输入标签"
            searchPlaceholder="搜索标签…"
            creatable
            onCreate={(query) => void createTag(query)}
            className="h-7 w-full"
          />
        </div>

        {prompt.kind === 'lora' ? (
          <div className="space-y-1">
            <FieldLabel>适用模型</FieldLabel>
            <MultiSelect
              options={baseModelOptions}
              value={prompt.baseModels}
              onChange={(models) => void changeBaseModels(models)}
              placeholder="请选择或输入适用模型"
              searchPlaceholder="搜索或输入模型…"
              creatable
              onCreate={(query) => void addBaseModel(query)}
              className="h-7 w-full"
            />
          </div>
        ) : null}

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>描述</FieldLabel>
            <CopyButton value={prompt.description} />
          </div>
          <Input
            value={description}
            spellCheck={false}
            placeholder="请输入描述"
            onChange={(event) => setDescription(event.target.value)}
            onBlur={() => void commitDescription()}
            className="h-7 text-xs"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>来源</FieldLabel>
            <CopyButton value={prompt.source} />
            {sourceValid ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="打开来源"
                onClick={() => {
                  void openUrl(prompt.source).catch(() => {
                    toast.error('打开链接失败，请检查默认浏览器设置')
                  })
                }}
              >
                <ExternalLink />
              </Button>
            ) : null}
          </div>
          <div className="relative">
            <Input
              value={source}
              spellCheck={false}
              placeholder="请输入来源"
              onChange={(event) => setSource(event.target.value)}
              onBlur={() => void commitSource()}
              className="h-7 pr-7 text-xs"
            />
            {prompt.source.length > 0 && !sourceValid ? (
              <TriangleAlert className="absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-destructive" />
            ) : null}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>相关词</FieldLabel>
            <CopyButton value={prompt.relatedTexts.join(', ')} />
          </div>
          <TagInput
            value={prompt.relatedTexts}
            placeholder="添加相关词"
            onChange={(next) => void update({ relatedTexts: next.map((item) => item.trim()) })}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <FieldLabel>示例</FieldLabel>
            <Button variant="outline" size="xs" onClick={() => void addExample()}>
              <Plus />
              添加示例
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setCandidatePage(1)
                setCandidateOpen(true)
              }}
            >
              <Plus />
              从已有示例添加
            </Button>
            <Button variant="outline" size="xs" onClick={() => void addImageExample()}>
              <Plus />
              添加示例图片
            </Button>
          </div>

          {linkedExamples.length === 0 ? (
            <EmptyState icon={Plus} title="暂无示例" description="点击上方按钮添加示例" />
          ) : (
            <div className="space-y-2">
              {linkedExamples.map((example) => (
                <ExampleView key={example.id} exampleId={example.id} promptId={prompt.id} />
              ))}
            </div>
          )}
        </div>
      </div>

      <Dialog open={candidateOpen} onOpenChange={setCandidateOpen}>
        <DialogContent className="flex h-[80vh] max-w-[80vw] flex-col sm:max-w-[80vw]">
          <DialogHeader>
            <DialogTitle>从已有示例添加</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border p-1">
            {visibleCandidates.length === 0 ? (
              <EmptyState icon={Plus} title="没有可添加的示例" description="示例需要包含图片" />
            ) : (
              <div className="grid grid-cols-4 gap-1">
                {visibleCandidates.map((example) => {
                  const image = images.find((item) => item.id === example.imageIds[0])
                  return (
                    <button
                      key={example.id}
                      type="button"
                      onClick={() => void linkExisting(example.id)}
                      className="overflow-hidden rounded-md border border-border transition-shadow hover:shadow-lg"
                    >
                      {image ? (
                        <img
                          src={getImageUrl(image.fileName)}
                          alt=""
                          loading="lazy"
                          className="aspect-square w-full object-contain"
                        />
                      ) : (
                        <div className="flex aspect-square items-center justify-center bg-secondary text-[11px] text-muted-foreground">
                          无图片
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <div className="flex justify-center">
            <Pagination page={candidatePage} pageCount={pageCount} onChange={setCandidatePage} />
          </div>
        </DialogContent>
      </Dialog>

      <ImageSourceDialog
        open={imageTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setImageTarget(null)
          }
        }}
        onConfirm={async (image) => {
          if (!imageTarget) {
            return
          }
          const current = useDataStore
            .getState()
            .examples.find((item) => item.id === imageTarget.id)
          if (!current) {
            return
          }
          await useDataStore.getState().example.update({
            id: current.id,
            imageIds: [...current.imageIds, image.id],
          })
        }}
      />
    </div>
  )
}
