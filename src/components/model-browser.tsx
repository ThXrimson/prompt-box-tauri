import { openUrl } from '@tauri-apps/plugin-opener'
import { Boxes, Copy, ExternalLink, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Lightbox } from '@/components/lightbox'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { copyText } from '@/lib/clipboard'
import { getImageUrl, getThumbnailUrl } from '@/lib/image-url'
import type { Example } from '@/lib/models'
import { matchTextPlus } from '@/lib/pinyin'
import { isValidUrl } from '@/lib/url'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'

export function ModelBrowser({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const models = useDataStore((state) => state.models)
  const examples = useDataStore((state) => state.examples)
  const images = useDataStore((state) => state.images)

  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ srcs: string[]; index: number } | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
    }
  }, [open])

  const visibleModels = useMemo(() => {
    const text = query.trim().toLowerCase()
    return models
      .filter((model) => {
        if (text.length === 0) {
          return true
        }
        return (
          matchTextPlus(model.name.trim().toLowerCase(), text) ||
          model.tags.some((tag) => matchTextPlus(tag.trim().toLowerCase(), text))
        )
      })
      .toSorted((a, b) => a.name.localeCompare(b.name))
  }, [models, query])

  const selected =
    visibleModels.find((model) => model.id === selectedId) ?? visibleModels[0] ?? null

  const modelExamples = useMemo(() => {
    if (!selected) {
      return []
    }
    return selected.exampleIds
      .map((id) => examples.find((item) => item.id === id))
      .filter((item): item is Example => item !== undefined)
  }, [selected, examples])

  const copy = (value: string, emptyMessage: string) => {
    if (value.trim().length === 0) {
      toast.warning(emptyMessage)
      return
    }
    void copyText(value)
  }

  const openExample = (example: Example) => {
    const srcs = example.imageIds
      .map((id) => images.find((item) => item.id === id))
      .filter((image): image is NonNullable<typeof image> => image !== undefined)
      .map((image) => getImageUrl(image.fileName))
    if (srcs.length === 0) {
      toast.warning('该示例没有图片')
      return
    }
    setPreview({ srcs, index: 0 })
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[70vh] max-w-[80vw] flex-col sm:max-w-[80vw]">
        <DialogHeader>
          <DialogTitle>模型库</DialogTitle>
          <DialogDescription>浏览模型标签、推荐推理参数与示例</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 gap-2">
          <div className="flex w-64 shrink-0 flex-col rounded-md border border-border">
            <div className="border-b border-border p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  spellCheck={false}
                  placeholder="搜索模型名或标签"
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-7 pl-7 text-xs"
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-1">
              {visibleModels.length === 0 ? (
                <EmptyState icon={Boxes} title="暂无模型" />
              ) : (
                visibleModels.map((model) => (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => setSelectedId(model.id)}
                    className={cn(
                      'flex w-full flex-col rounded-md px-2 py-1 text-left transition-colors hover:bg-accent',
                      selected?.id === model.id && 'bg-accent',
                    )}
                  >
                    <span className="truncate text-xs">{model.name}</span>
                    {model.tags.length > 0 ? (
                      <span className="truncate text-[11px] text-muted-foreground">
                        {model.tags.join(' · ')}
                      </span>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border p-3">
            {selected ? (
              <div className="space-y-3">
                <div className="flex items-center gap-1">
                  <h3 className="min-w-0 truncate text-sm font-medium">{selected.name}</h3>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="复制模型名"
                    onClick={() => copy(selected.name, '没有可复制的文本')}
                  >
                    <Copy />
                  </Button>
                </div>

                {selected.source ? (
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium tracking-wide text-muted-foreground">
                      来源
                    </div>
                    <div className="flex min-w-0 items-center gap-1">
                      {isValidUrl(selected.source) ? (
                        <button
                          type="button"
                          title={selected.source}
                          onClick={() => {
                            void openUrl(selected.source).catch(() => {
                              toast.error('打开链接失败，请检查默认浏览器设置')
                            })
                          }}
                          className="min-w-0 truncate font-mono text-[11px] text-primary hover:underline"
                        >
                          {selected.source}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
                          {selected.source}
                        </span>
                      )}
                      {isValidUrl(selected.source) ? (
                        <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                      ) : null}
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="复制来源"
                        onClick={() => copy(selected.source, '没有可复制的文本')}
                      >
                        <Copy />
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <div className="text-[11px] font-medium tracking-wide text-muted-foreground">
                    标签
                  </div>
                  {selected.tags.length === 0 ? (
                    <div className="text-xs text-muted-foreground">暂无标签</div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {selected.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
                      推荐推理参数
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="复制推理参数"
                      onClick={() => copy(selected.inferenceParams, '没有可复制的文本')}
                    >
                      <Copy />
                    </Button>
                  </div>
                  <pre className="max-h-40 overflow-y-auto rounded-md bg-secondary/50 p-2 font-mono text-[11px] whitespace-pre-wrap">
                    {selected.inferenceParams || '暂无推荐参数'}
                  </pre>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-medium tracking-wide text-muted-foreground">
                    示例
                  </div>
                  {modelExamples.length === 0 ? (
                    <div className="text-xs text-muted-foreground">暂无示例</div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {modelExamples.map((example) => {
                        const image = images.find((item) => item.id === example.imageIds[0])
                        return (
                          <button
                            key={example.id}
                            type="button"
                            onClick={() => openExample(example)}
                            className="overflow-hidden rounded-md border border-border text-left transition-shadow hover:shadow-lg"
                          >
                            {image ? (
                              <img
                                src={getThumbnailUrl(image.fileName, 480)}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="aspect-square w-full object-cover"
                              />
                            ) : (
                              <div className="flex aspect-square items-center justify-center bg-secondary text-[11px] text-muted-foreground">
                                无图片
                              </div>
                            )}
                            <div className="line-clamp-2 px-1.5 py-1 text-[11px] break-all text-muted-foreground">
                              {example.positive || '（无正面文本）'}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState
                icon={Boxes}
                title="没有匹配的模型"
                description="换个关键词，或到模型页添加模型"
              />
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onOpenChange(false)
              navigate('/models')
            }}
          >
            <Boxes />
            管理模型
          </Button>
        </div>
      </DialogContent>
      </Dialog>

      <Lightbox
        open={preview !== null}
        onOpenChange={(next) => {
          if (!next) {
            setPreview(null)
          }
        }}
        srcs={preview?.srcs ?? []}
        index={preview?.index ?? 0}
      />
    </>
  )
}
