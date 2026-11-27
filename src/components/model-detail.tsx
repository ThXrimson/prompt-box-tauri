import { Copy, ExternalLink, Loader2, Tags, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { ExampleManager } from '@/components/example-manager'
import { MultiSelect } from '@/components/multi-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { copyText } from '@/lib/clipboard'
import { isCode } from '@/lib/errors'
import { isValidUrl } from '@/lib/url'
import { useDataStore } from '@/store/data'

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[11px] font-medium tracking-wide text-muted-foreground">{children}</span>
  )
}

export function ModelDetail({ modelId, className }: { modelId: string; className?: string }) {
  const model = useDataStore((state) => state.models.find((item) => item.id === modelId))
  const navigate = useNavigate()

  useEffect(() => {
    if (!model) {
      toast.error('模型不存在或已被删除')
      navigate('/models')
    }
  }, [model, navigate])

  if (!model) {
    return null
  }
  return <ModelDetailBody modelId={modelId} className={className} />
}

function ModelDetailBody({ modelId, className }: { modelId: string; className?: string }) {
  const model = useDataStore((state) => state.models.find((item) => item.id === modelId))
  const models = useDataStore((state) => state.models)
  const [name, setName] = useState(model?.name ?? '')
  const [source, setSource] = useState(model?.source ?? '')
  const [params, setParams] = useState(model?.inferenceParams ?? '')

  useEffect(() => {
    setName(model?.name ?? '')
  }, [model?.name])
  useEffect(() => {
    setSource(model?.source ?? '')
  }, [model?.source])
  useEffect(() => {
    setParams(model?.inferenceParams ?? '')
  }, [model?.inferenceParams])

  const tagOptions = useMemo(() => {
    const tags = new Set<string>()
    for (const item of models) {
      for (const tag of item.tags) {
        tags.add(tag)
      }
    }
    return [...tags]
      .sort((a, b) => a.localeCompare(b))
      .map((tag) => ({ value: tag, label: tag }))
  }, [models])

  if (!model) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    )
  }

  const update = async (patch: Record<string, unknown>) => {
    try {
      await useDataStore.getState().model.update({ id: model.id, ...patch })
      return true
    } catch (error) {
      if (isCode(error, 'EXISTS')) {
        toast.error('已存在同名的模型')
      } else if (isCode(error, 'NOT_FOUND')) {
        toast.error('未找到对应的模型')
      } else {
        toast.error('更新模型失败')
      }
      return false
    }
  }

  const commitName = async () => {
    const next = name.trim()
    if (next === model.name) {
      setName(model.name)
      return
    }
    if (next.length === 0) {
      toast.warning('模型名不能为空')
      setName(model.name)
      return
    }
    if (!(await update({ name: next }))) {
      setName(model.name)
    }
  }

  const commitSource = async () => {
    const next = source.trim()
    if (next === model.source) {
      setSource(model.source)
      return
    }
    if (!(await update({ source: next }))) {
      setSource(model.source)
    }
  }

  const commitParams = async () => {
    if (params === model.inferenceParams) {
      return
    }
    if (!(await update({ inferenceParams: params }))) {
      setParams(model.inferenceParams)
    }
  }

  const addTag = async (query: string) => {
    const tag = query.trim()
    if (tag.length === 0 || model.tags.includes(tag)) {
      return
    }
    await update({ tags: [...model.tags, tag] })
  }

  const attachExample = (exampleId: string) =>
    update({ exampleIds: [...model.exampleIds, exampleId] })

  return (
    <div className={`flex h-full min-h-0 flex-col gap-2 ${className ?? ''}`}>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-2">
        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>模型名</FieldLabel>
          </div>
          <Input
            value={name}
            spellCheck={false}
            placeholder="请输入模型名"
            onChange={(event) => setName(event.target.value)}
            onBlur={() => void commitName()}
            className="h-7 text-xs"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>来源</FieldLabel>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="复制来源"
              onClick={() => {
                if (model.source.trim().length === 0) {
                  toast.warning('没有可复制的文本')
                  return
                }
                void copyText(model.source)
              }}
            >
              <Copy />
            </Button>
            {isValidUrl(model.source) ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="打开来源"
                onClick={() => {
                  void openUrl(model.source).catch(() => {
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
              placeholder="请输入来源链接"
              onChange={(event) => setSource(event.target.value)}
              onBlur={() => void commitSource()}
              className="h-7 pr-7 text-xs"
            />
            {model.source.length > 0 && !isValidUrl(model.source) ? (
              <TriangleAlert className="absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-destructive" />
            ) : null}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>标签</FieldLabel>
            <Tags className="size-3 text-muted-foreground" />
          </div>
          <MultiSelect
            options={tagOptions}
            value={model.tags}
            onChange={(tags) => void update({ tags })}
            placeholder="请选择或输入模型标签"
            searchPlaceholder="搜索或输入标签…"
            creatable
            onCreate={(query) => void addTag(query)}
            className="h-7 w-full"
          />
          <p className="text-[10px] text-muted-foreground">
            模型标签独立于提示词标签；候选来自全部模型已有标签。
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <FieldLabel>推荐推理参数</FieldLabel>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="复制推理参数"
              onClick={() => {
                if (model.inferenceParams.trim().length === 0) {
                  toast.warning('没有可复制的文本')
                  return
                }
                void copyText(model.inferenceParams)
              }}
            >
              <Copy />
            </Button>
          </div>
          <Textarea
            value={params}
            spellCheck={false}
            placeholder={'例如：Steps 30, CFG 5, Sampler Euler a, 1024×1024'}
            onChange={(event) => setParams(event.target.value)}
            onBlur={() => void commitParams()}
            className="min-h-24 text-xs"
          />
        </div>

        <ExampleManager
          exampleIds={model.exampleIds}
          modelId={model.id}
          onAttach={attachExample}
        />
      </div>
    </div>
  )
}
