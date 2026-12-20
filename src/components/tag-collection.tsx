import { ChevronRight, Info, Plus, Trash2 } from 'lucide-react'
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Lightbox } from '@/components/lightbox'
import { PromptCard } from '@/components/prompt-card'
import { PromptDetail } from '@/components/prompt-detail'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { isCode } from '@/lib/errors'
import { getImageUrl } from '@/lib/image-url'
import { UNCATEGORIZED } from '@/lib/models'
import type { Prompt } from '@/lib/models'
import { matchTextPlus } from '@/lib/pinyin'
import { cn } from '@/lib/utils'
import { useDataStore } from '@/store/data'
import { confirm } from '@/store/dialog'

export interface TagCollectionHandle {
  scrollPromptIntoView: (text: string) => void
  selectPrompt: (promptId: string) => void
}

const CARD_MIN_WIDTH = 190
const CARD_GAP = 6
// `w-90` (360px) + `ml-2` (8px) of the detail panel, i.e. how much wider the
// list gets when the panel is closed.
const DETAIL_PANEL_SPACE = 368

function columnCount(width: number, minWidth: number) {
  return Math.max(1, Math.floor((width + CARD_GAP) / (minWidth + CARD_GAP)))
}

/**
 * `auto-fill` changes the column count at discrete widths, so a threshold can
 * land right at the end of the panel animation (cards suddenly move rows).
 * Shift the thresholds so both animation endpoints are the same distance away
 * from the nearest column change. The endpoint column counts of the 190px
 * baseline are preserved, so resting card sizes do not change.
 */
function balancedCardMinWidth(closedWidth: number, openWidth: number) {
  const closedCount = columnCount(closedWidth, CARD_MIN_WIDTH)
  const openCount = columnCount(openWidth, CARD_MIN_WIDTH)
  const boundaries = closedCount - openCount
  if (boundaries <= 0 || openWidth <= 0) {
    return CARD_MIN_WIDTH
  }
  // Equal margins: first column change is `margin` above the open width, the
  // last one is `margin` below the closed width.
  const minWidth =
    (closedWidth +
      openWidth -
      2 * openCount * CARD_GAP -
      (boundaries - 1) * CARD_GAP) /
    (2 * openCount + boundaries + 1)
  if (
    !Number.isFinite(minWidth) ||
    minWidth <= 0 ||
    columnCount(closedWidth, minWidth) !== closedCount ||
    columnCount(openWidth, minWidth) !== openCount
  ) {
    return CARD_MIN_WIDTH
  }
  return Math.round(minWidth * 100) / 100
}

export const TagCollection = forwardRef<
  TagCollectionHandle,
  {
    tag: { id: string; text: string }
    usedPromptIds: string[]
    onAddToWorkspace: (prompt: Prompt) => void
  }
>(function TagCollection({ tag, usedPromptIds, onAddToWorkspace }, ref) {
  const prompts = useDataStore((state) => state.prompts)
  const examples = useDataStore((state) => state.examples)
  const images = useDataStore((state) => state.images)

  const [input, setInput] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [glow, setGlow] = useState<{ id: string; nonce: number } | null>(null)
  const glowNonce = useRef(0)
  const scrolledGlow = useRef(0)
  const cardRefs = useRef(new Map<string, HTMLDivElement>())
  const gridRef = useRef<HTMLDivElement | null>(null)
  const gridObserverRef = useRef<ResizeObserver | null>(null)
  const [cardMinWidth, setCardMinWidth] = useState(CARD_MIN_WIDTH)
  const panelOpenRef = useRef(false)
  const panelAnimating = useRef(false)
  const panelAnimTimer = useRef(0)

  const tagPrompts = useMemo(() => {
    if (tag.id === UNCATEGORIZED) {
      return prompts.filter((prompt) => prompt.tagIds.length === 0)
    }
    return prompts.filter((prompt) => prompt.tagIds.includes(tag.id))
  }, [prompts, tag.id])

  const visible = useMemo(() => {
    const query = input.trim()
    return tagPrompts
      .filter((prompt) => {
        if (query.length === 0) {
          return true
        }
        return (
          matchTextPlus(prompt.text, query) ||
          (prompt.translation.length > 0 && matchTextPlus(prompt.translation, query))
        )
      })
      .toSorted((a, b) => {
        const aUsed = usedPromptIds.includes(a.id) ? 1 : 0
        const bUsed = usedPromptIds.includes(b.id) ? 1 : 0
        if (aUsed !== bUsed) {
          return bUsed - aUsed
        }
        if (a.rate !== b.rate) {
          return b.rate - a.rate
        }
        const byText = a.text.localeCompare(b.text)
        if (byText !== 0) {
          return byText
        }
        return b.updateTime - a.updateTime
      })
  }, [tagPrompts, input, usedPromptIds])

  const imageFileNames = useMemo(() => {
    const map = new Map<string, string>()
    for (const prompt of visible) {
      outer: for (const exampleId of prompt.exampleIds) {
        const example = examples.find((item) => item.id === exampleId)
        if (!example) {
          continue
        }
        for (const imageId of example.imageIds) {
          const image = images.find((item) => item.id === imageId)
          if (image) {
            map.set(prompt.id, image.fileName)
            break outer
          }
        }
      }
    }
    return map
  }, [visible, examples, images])

  useEffect(() => {
    if (!glow || scrolledGlow.current === glow.nonce) {
      return
    }
    const element = cardRefs.current.get(glow.id)
    if (!element) {
      return
    }
    scrolledGlow.current = glow.nonce
    element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
  }, [glow, tag.id, visible])

  useEffect(() => {
    if (panelOpen || !selectedId) {
      return
    }
    const timer = window.setTimeout(() => setSelectedId(null), 220)
    return () => window.clearTimeout(timer)
  }, [panelOpen, selectedId])

  const syncCardMinWidth = useCallback(() => {
    const grid = gridRef.current
    if (!grid) {
      return
    }
    const width = grid.clientWidth
    if (width <= 0) {
      return
    }
    const closedWidth = panelOpenRef.current ? width + DETAIL_PANEL_SPACE : width
    setCardMinWidth(balancedCardMinWidth(closedWidth, closedWidth - DETAIL_PANEL_SPACE))
  }, [])

  const attachGrid = useCallback(
    (element: HTMLDivElement | null) => {
      gridRef.current = element
      gridObserverRef.current?.disconnect()
      gridObserverRef.current = null
      if (!element) {
        return
      }
      const observer = new ResizeObserver(() => {
        if (!panelAnimating.current) {
          syncCardMinWidth()
        }
      })
      observer.observe(element)
      gridObserverRef.current = observer
      syncCardMinWidth()
    },
    [syncCardMinWidth],
  )

  useEffect(() => {
    panelOpenRef.current = panelOpen
  }, [panelOpen])

  useEffect(
    () => () => {
      gridObserverRef.current?.disconnect()
      window.clearTimeout(panelAnimTimer.current)
    },
    [],
  )

  useImperativeHandle(ref, () => ({
    scrollPromptIntoView: (text: string) => {
      setInput('')
      const prompt = prompts.find((item) => item.text === text)
      if (!prompt) {
        return
      }
      glowNonce.current += 1
      setGlow({ id: prompt.id, nonce: glowNonce.current })
    },
    selectPrompt: (promptId: string) => openDetail(promptId),
  }))

  const addOrFilter = async () => {
    const text = input.trim()
    if (text.length === 0) {
      return
    }
    if (tagPrompts.some((prompt) => prompt.text === text)) {
      return
    }
    if (tag.id !== UNCATEGORIZED) {
      const existing = useDataStore.getState().prompts.find((prompt) => prompt.text === text)
      if (existing) {
        try {
          await useDataStore.getState().prompt.update({
            id: existing.id,
            tagIds: [tag.id, ...existing.tagIds],
          })
          toast.success(`提示词已存在，并添加到标签: ${tag.text}`)
        } catch {
          toast.error('添加提示词时更新标签失败')
        }
        return
      }
    }
    try {
      const created = await useDataStore.getState().prompt.create({
        text,
        tagIds: tag.id === UNCATEGORIZED ? [] : [tag.id],
      })
      toast.success(`新增提示词并添加成功: ${created.text}`)
      setInput('')
    } catch (error) {
      toast.error(isCode(error, 'EXISTS') ? '提示词已存在' : '新增提示词并添加失败')
    }
  }

  const removeTag = async (promptId: string) => {
    const prompt = useDataStore.getState().prompts.find((item) => item.id === promptId)
    if (!prompt) {
      toast.error('提示词不存在')
      return
    }
    try {
      await useDataStore.getState().prompt.update({
        id: promptId,
        tagIds: prompt.tagIds.filter((id) => id !== tag.id),
      })
      toast.success('提示词移除成功')
    } catch {
      toast.error('提示词移除失败')
    }
  }

  const markPanelAnimating = () => {
    panelAnimating.current = true
    window.clearTimeout(panelAnimTimer.current)
    panelAnimTimer.current = window.setTimeout(() => {
      panelAnimating.current = false
      syncCardMinWidth()
    }, 220)
  }

  const openDetail = (promptId: string) => {
    setSelectedId(promptId)
    setPanelOpen(true)
    markPanelAnimating()
  }

  const closeDetail = () => {
    setPanelOpen(false)
    markPanelAnimating()
  }

  const deletePrompt = async (promptId: string) => {
    const ok = await confirm({
      title: '确定删除此提示词？',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) {
      return
    }
    closeDetail()
    try {
      await useDataStore.getState().prompt.delete(promptId)
      toast.success('成功删除提示词')
    } catch {
      toast.error('删除提示词失败')
    }
  }

  return (
    <div
      className="material-panel flex h-full min-h-0 rounded-lg border border-border p-2"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeDetail()
        }
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-xs font-bold">{tag.text}</span>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button variant="ghost" size="icon-xs" aria-label="说明">
                  <Info />
                </Button>
              }
            />
            <TooltipContent>左键打开示例；右键打开图片</TooltipContent>
          </Tooltip>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="添加"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground"
            onClick={() => void addOrFilter()}
          >
            <Plus className="size-3.5" />
          </button>
          <Input
            value={input}
            spellCheck={false}
            placeholder="添加或筛选"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void addOrFilter()
              }
            }}
            className="h-7 text-xs"
          />
        </div>

        <div
          className="min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-gutter:stable]"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeDetail()
            }
          }}
        >
          {visible.length === 0 ? (
            <EmptyState icon={Plus} title="暂无提示词" />
          ) : (
            <div
              ref={attachGrid}
              className="grid gap-1.5"
              style={{
                gridTemplateColumns: `repeat(auto-fill, minmax(${cardMinWidth}px, 1fr))`,
              }}
            >
              {visible.map((prompt) => (
                <div
                  key={prompt.id}
                  ref={(element) => {
                    if (element) {
                      cardRefs.current.set(prompt.id, element)
                    } else {
                      cardRefs.current.delete(prompt.id)
                    }
                  }}
                  className="min-w-0"
                  onClick={() => setGlow(null)}
                >
                  <PromptCard
                    prompt={prompt}
                    selected={usedPromptIds.includes(prompt.id)}
                    imageFileName={imageFileNames.get(prompt.id)}
                    glowing={glow?.id === prompt.id}
                    onAddToWorkspace={() => onAddToWorkspace(structuredClone(prompt))}
                    onRemove={() => void removeTag(prompt.id)}
                    onSelect={() => openDetail(prompt.id)}
                    onPreview={() => {
                      const fileName = imageFileNames.get(prompt.id)
                      if (fileName) {
                        setPreviewUrl(getImageUrl(fileName))
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div
        aria-hidden={!panelOpen}
        className={cn(
          'min-h-0 shrink-0 overflow-hidden transition-[width,margin-left] duration-200',
          panelOpen
            ? 'ml-2 w-90 ease-out'
            : 'ml-0 w-0 ease-[cubic-bezier(0.25,1,0.5,1)]',
        )}
      >
        <div className="flex h-full w-90 flex-col gap-2">
          {selectedId ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border p-2">
                <PromptDetail promptId={selectedId} />
              </div>
              <div className="flex gap-1">
                <Button variant="outline" size="sm" className="flex-1" onClick={closeDetail}>
                  <ChevronRight />
                  收起
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  className="flex-3"
                  onClick={() => void deletePrompt(selectedId)}
                >
                  <Trash2 />
                  删除
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <Lightbox
        open={previewUrl !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewUrl(null)
          }
        }}
        srcs={previewUrl ? [previewUrl] : []}
        index={0}
      />
    </div>
  )
})
