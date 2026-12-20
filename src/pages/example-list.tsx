import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import 'dayjs/locale/zh-cn'
import { ImageOff, Images, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ExampleView } from '@/components/example-view'
import { Navigator } from '@/components/navigator'
import { Pagination } from '@/components/pagination'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getThumbnailUrl } from '@/lib/image-url'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

dayjs.extend(relativeTime)
dayjs.locale('zh-cn')

const PAGE_SIZE = 12
const IMAGE_FILTERS = [
  { label: '全部', value: 'all' },
  { label: '有图片', value: 'with-images' },
  { label: '无图片', value: 'without-images' },
] as const

type ImageFilter = (typeof IMAGE_FILTERS)[number]['value']

export function ExampleList() {
  const examples = useDataStore((state) => state.examples)
  const images = useDataStore((state) => state.images)
  const [page, setPage] = useState(1)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [imageFilter, setImageFilter] = useState<ImageFilter>('all')
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return examples.filter((example) => {
      if (imageFilter === 'with-images' && example.imageIds.length === 0) return false
      if (imageFilter === 'without-images' && example.imageIds.length > 0) return false
      return !needle || [example.positive, example.negative, example.extra].some((text) =>
        text.toLocaleLowerCase().includes(needle),
      )
    }).toSorted((a, b) => b.updateTime - a.updateTime)
  }, [examples, query, imageFilter])
  const imageMap = useMemo(() => new Map(images.map((image) => [image.id, image])), [images])
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const visiblePage = Math.min(page, pageCount)
  const current = filtered.slice((visiblePage - 1) * PAGE_SIZE, visiblePage * PAGE_SIZE)
  const selected = examples.find((example) => example.id === currentId)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [visiblePage, query, imageFilter])

  const createExample = async () => {
    try {
      const created = await useDataStore.getState().example.create({})
      setQuery('')
      setImageFilter('all')
      setPage(1)
      setCurrentId(created.id)
      toast.success('添加示例成功')
    } catch {
      toast.error('添加示例失败')
    }
  }

  const deleteEmptyExamples = async () => {
    const empty = useDataStore.getState().examples.filter((example) =>
      example.positive.length === 0 && example.negative.length === 0 &&
      example.extra === '' && example.imageIds.length === 0,
    )
    if (empty.length === 0) {
      toast.info('没有空示例可删除')
      return
    }
    const ok = await confirm({
      title: `删除 ${empty.length} 个空示例？`,
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await useDataStore.getState().example.deleteMany(empty.map((example) => example.id))
      toast.success(`已删除 ${empty.length} 个空示例`)
    } catch {
      toast.error('删除空示例失败')
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <Navigator>
        <span className="text-sm font-semibold tracking-tight">示例库</span>
        <span className="text-[11px] text-muted-foreground">{examples.length} 个示例</span>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => void deleteEmptyExamples()}>
            <Trash2 /> 清理空示例
          </Button>
          <Button size="sm" onClick={() => void createExample()}>
            <Plus /> 添加示例
          </Button>
        </div>
      </Navigator>

      <div className="flex min-h-0 flex-1 flex-col gap-2 lg:flex-row">
        <section aria-label="示例浏览" className="material-panel flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-border">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border p-2">
            <div data-search-input className="relative min-w-40 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                aria-label="搜索示例文本"
                placeholder="搜索正面、负面或额外文本…"
                className="h-8 pr-8 pl-7 text-xs"
                onChange={(event) => { setQuery(event.target.value); setPage(1) }}
              />
              {query ? <Button size="icon-xs" variant="ghost" aria-label="清除搜索"
                className="absolute top-1/2 right-1 -translate-y-1/2"
                onClick={() => { setQuery(''); setPage(1) }}><X /></Button> : null}
            </div>
            <Segmented options={[...IMAGE_FILTERS]} value={imageFilter} ariaLabel="图片筛选"
              onChange={(value) => { setImageFilter(value); setPage(1) }} />
          </div>
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <EmptyState icon={ImageOff} title={examples.length === 0 ? '暂无示例' : '没有匹配的示例'}
                description={examples.length === 0 ? '添加示例，保存图片与生成提示词' : '试试其他关键词或图片筛选'}
                action={examples.length === 0 ? <Button size="sm" onClick={() => void createExample()}><Plus /> 添加示例</Button>
                  : <Button size="sm" variant="outline" onClick={() => { setQuery(''); setImageFilter('all'); setPage(1) }}>重置筛选</Button>} />
            ) : (
              <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 160px), 1fr))' }}>
                {current.map((example) => {
                  const image = example.imageIds[0] ? imageMap.get(example.imageIds[0]) : undefined
                  const summary = example.positive.trim() || example.negative.trim() || example.extra.trim()
                  const active = selected?.id === example.id
                  return (
                    <button key={example.id} type="button" data-example-card={example.id}
                      aria-pressed={active} aria-label={`查看示例：${summary.slice(0, 80) || '空示例'}`}
                      onClick={() => setCurrentId(example.id)}
                      className={cn(
                        'group min-w-0 overflow-hidden rounded-lg border bg-card text-left transition-colors outline-none hover:border-ring/60 focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'border-primary bg-accent' : 'border-border',
                      )}>
                      <div className="relative aspect-4/3 overflow-hidden bg-secondary">
                        {image ? <img src={getThumbnailUrl(image.fileName, 480)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                          : <div className="flex size-full flex-col items-center justify-center gap-1 text-muted-foreground"><ImageOff className="size-7 opacity-35" /><span className="text-[11px]">无图片</span></div>}
                        {example.imageIds.length > 0 ? <span className="absolute right-1.5 bottom-1.5 flex items-center gap-1 rounded bg-image-overlay/60 px-1.5 py-0.5 text-[11px] text-image-overlay-foreground"><Images className="size-3" />{example.imageIds.length}</span> : null}
                      </div>
                      <div className="space-y-1.5 p-2">
                        <p className={cn('line-clamp-2 min-h-8 text-xs leading-4', !summary && 'text-muted-foreground')} title={summary || '空示例'}>{summary || '空示例 · 添加图片或提示词'}</p>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                          <time dateTime={dayjs(example.updateTime).toISOString()} title={dayjs(example.updateTime).format('YYYY-MM-DD HH:mm')}>{dayjs(example.updateTime).fromNow()}</time>
                          <span className={active ? 'text-primary' : ''}>{active ? '正在查看' : '查看详情'}</span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <footer className="flex shrink-0 flex-col gap-2 border-t border-border p-2">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
              <span aria-live="polite">{filtered.length === 0 ? '没有结果' : `显示 ${(visiblePage - 1) * PAGE_SIZE + 1}–${Math.min(visiblePage * PAGE_SIZE, filtered.length)} 项，共 ${filtered.length} 项`}</span>
              <span>{filtered.length > 0 ? `第 ${visiblePage} / ${pageCount} 页 · 每页 ${PAGE_SIZE} 项` : `每页 ${PAGE_SIZE} 项`}</span>
            </div>
            <Pagination page={visiblePage} pageCount={pageCount} onChange={setPage} size="default" withJump={pageCount > 7} />
          </footer>
        </section>

        <aside aria-label="示例详情" className={cn(
          'material-panel min-h-0 shrink-0 flex-col overflow-hidden rounded-lg border border-border lg:flex lg:w-88',
          selected ? 'flex h-[46%] lg:h-auto' : 'hidden',
        )}>
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
            <h2 className="text-xs font-semibold">示例详情</h2>
            {selected ? <Button size="icon-xs" variant="ghost" aria-label="关闭示例详情" onClick={() => setCurrentId(null)}><X /></Button> : null}
          </div>
          {selected ? <div className="min-h-0 flex-1 overflow-y-auto p-3"><ExampleView key={selected.id} exampleId={selected.id} layout="column" /></div>
            : <EmptyState icon={Images} title="选择一个示例" description="在左侧浏览图片和内容，点击卡片在这里编辑" className="flex-1" />}
        </aside>
      </div>
    </div>
  )
}
