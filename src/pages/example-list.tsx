import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import 'dayjs/locale/zh-cn'
import { ChevronDown, ChevronUp, ImageOff, Images, Info, Maximize2, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ExampleView } from '@/components/example-view'
import { Navigator } from '@/components/navigator'
import { Pagination } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getThumbnailUrl } from '@/lib/image-url'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

dayjs.extend(relativeTime)
dayjs.locale('zh-cn')

const GRID_GAP = 8
const MIN_CARD_WIDTH = 180
const CARD_INFO_HEIGHT = 32

export function ExampleList() {
  const examples = useDataStore((state) => state.examples)
  const images = useDataStore((state) => state.images)

  const [page, setPage] = useState(1)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [lastId, setLastId] = useState<string | null>(null)
  const [grid, setGrid] = useState({ columns: 5, perPage: 15 })
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const cardRefs = useRef(new Map<string, HTMLDivElement>())

  // The card grid is sized from the available area, but the inspector panel must
  // not re-page the list under the pointer: while it is open the grid keeps the
  // height it had before it opened, so the current page never shifts.
  const panelOpenRef = useRef(false)
  const baseHeightRef = useRef(0)
  const pageRef = useRef(page)
  const perPageRef = useRef(grid.perPage)
  panelOpenRef.current = currentId !== null
  pageRef.current = page
  perPageRef.current = grid.perPage

  useEffect(() => {
    const element = scrollRef.current
    if (!element) {
      return
    }
    const measure = () => {
      const width = element.clientWidth
      if (width < 120) {
        return
      }
      const height = panelOpenRef.current ? baseHeightRef.current : element.clientHeight
      if (height < 120) {
        return
      }
      if (!panelOpenRef.current) {
        baseHeightRef.current = height
      }
      const columns = Math.max(2, Math.floor((width + GRID_GAP) / (MIN_CARD_WIDTH + GRID_GAP)))
      const cardWidth = (width - GRID_GAP * (columns - 1)) / columns
      const cardHeight = (cardWidth * 3) / 4 + CARD_INFO_HEIGHT
      const rows = Math.max(1, Math.floor((height + GRID_GAP) / (cardHeight + GRID_GAP)))
      const perPage = columns * rows
      setGrid((current) =>
        current.columns === columns && current.perPage === perPage
          ? current
          : { columns, perPage },
      )
      if (perPage !== perPageRef.current) {
        // Keep the item at the top of the page visible instead of jumping.
        const anchor = (pageRef.current - 1) * perPageRef.current
        setPage(Math.floor(anchor / perPage) + 1)
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Bring the card that was just clicked back into view when the panel opens.
  useEffect(() => {
    if (!currentId) {
      return
    }
    const element = cardRefs.current.get(currentId)
    element?.scrollIntoView({ block: 'nearest' })
  }, [currentId])

  const sorted = useMemo(
    () => examples.toSorted((a, b) => b.updateTime - a.updateTime),
    [examples],
  )
  const pageSize = grid.perPage
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const current = sorted.slice((page - 1) * pageSize, page * pageSize)

  const imageMap = useMemo(() => new Map(images.map((image) => [image.id, image])), [images])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [page])

  useEffect(() => {
    if (page > pageCount) {
      setPage(pageCount)
    }
  }, [page, pageCount])

  const info = `第 ${sorted.length === 0 ? 0 : (page - 1) * pageSize + 1}-${Math.min(
    page * pageSize,
    sorted.length,
  )} 项，共 ${sorted.length} 项`

  const createExample = async () => {
    try {
      await useDataStore.getState().example.create({})
      toast.success('添加示例成功')
    } catch {
      toast.error('添加示例失败')
    }
  }

  const deleteEmptyExamples = async () => {
    const empty = useDataStore
      .getState()
      .examples.filter(
        (example) =>
          example.positive.length === 0 &&
          example.negative.length === 0 &&
          example.extra === '' &&
          example.imageIds.length === 0,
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
    if (!ok) {
      return
    }
    try {
      await useDataStore.getState().example.deleteMany(empty.map((example) => example.id))
      toast.success(`已删除 ${empty.length} 个空示例`)
    } catch {
      toast.error('删除空示例失败')
    }
  }

  const togglePanel = () => {
    if (currentId === null) {
      setCurrentId(lastId)
      setLastId(null)
    } else {
      setLastId(currentId)
      setCurrentId(null)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <Navigator>
        <span className="text-sm font-semibold tracking-tight">示例库</span>
        <Button size="sm" onClick={() => void createExample()}>
          <Plus />
          添加示例
        </Button>
        <Button size="sm" variant="destructive" onClick={() => void deleteEmptyExamples()}>
          <Trash2 />
          删除空示例
        </Button>
        <span className="ml-auto text-[11px] text-muted-foreground">{info}</span>
      </Navigator>

      <div className="material-panel flex min-h-0 flex-1 flex-col rounded-lg border border-border p-2">
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          {sorted.length === 0 ? (
            <EmptyState
              icon={ImageOff}
              title="暂无示例"
              description="点击上方按钮添加第一个示例"
            />
          ) : (
            <div
              className="grid"
              style={{
                gap: GRID_GAP,
                gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
              }}
            >
              {current.map((example) => {
                const image = example.imageIds[0] ? imageMap.get(example.imageIds[0]) : undefined
                return (
                  <div
                    key={example.id}
                    ref={(element) => {
                      if (element) {
                        cardRefs.current.set(example.id, element)
                      } else {
                        cardRefs.current.delete(example.id)
                      }
                    }}
                    onClick={() => setCurrentId(example.id)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setCurrentId(example.id)
                    }}
                    className={cn(
                      'group cursor-pointer overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-ring/60',
                      currentId === example.id && 'border-primary',
                    )}
                  >
                    <div className="relative aspect-4/3 overflow-hidden bg-secondary">
                      {image ? (
                        <img
                          src={getThumbnailUrl(image.fileName, 480)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center text-muted-foreground">
                          <ImageOff className="size-9 opacity-35" />
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-image-overlay/25 opacity-0 transition-opacity group-hover:opacity-100">
                        <Maximize2 className="size-5 text-image-overlay-foreground" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                      <span className="truncate text-[11px] text-muted-foreground">
                        {dayjs(example.updateTime).fromNow()}
                      </span>
                      {example.imageIds.length > 0 ? (
                        <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-muted-foreground">
                          <Images className="size-3" />
                          {example.imageIds.length}
                        </span>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <Pagination page={page} pageCount={pageCount} onChange={setPage} withJump />
          <div className="ml-auto flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button variant="ghost" size="icon-xs" aria-label="提示">
                    <Info />
                  </Button>
                }
              />
              <TooltipContent>左键封面打开预览；右键封面打开画廊</TooltipContent>
            </Tooltip>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="切换详情面板"
              disabled={currentId === null && lastId === null}
              onClick={togglePanel}
            >
              {currentId === null ? <ChevronUp /> : <ChevronDown />}
            </Button>
          </div>
        </div>

        {currentId ? (
          <div className="mt-2 max-h-[45%] shrink-0 overflow-y-auto rounded-lg border border-border p-2">
            <ExampleView exampleId={currentId} />
          </div>
        ) : null}
      </div>
    </div>
  )
}
