import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

export function Lightbox({
  open,
  onOpenChange,
  srcs,
  index,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  srcs: string[]
  index: number
}) {
  const [current, setCurrent] = useState(index)

  useEffect(() => {
    if (open) {
      setCurrent(index)
    }
  }, [open, index])

  useEffect(() => {
    if (!open || srcs.length === 0) {
      return
    }
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        setCurrent((value) => (value - 1 + srcs.length) % srcs.length)
      } else if (event.key === 'ArrowRight') {
        setCurrent((value) => (value + 1) % srcs.length)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, srcs.length])

  const total = srcs.length
  const src = srcs[current]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton
        className="max-w-[92vw] gap-0 border-none bg-transparent p-0 shadow-none ring-0 sm:max-w-[92vw]"
      >
        <DialogTitle className="sr-only">图片预览</DialogTitle>
        <div
          className="flex min-h-[82vh] items-center justify-center gap-2"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onOpenChange(false)
            }
          }}
        >
          {total > 1 ? (
            <button
              type="button"
              aria-label="上一张"
              onClick={() => setCurrent((value) => (value - 1 + total) % total)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card/80 text-foreground shadow ring-1 ring-border hover:bg-accent"
            >
              <ChevronLeft className="size-4" />
            </button>
          ) : null}
          {src ? (
            <img
              src={src}
              alt=""
              className="max-h-[82vh] max-w-[82vw] rounded-lg object-contain shadow-2xl"
            />
          ) : null}
          {total > 1 ? (
            <button
              type="button"
              aria-label="下一张"
              onClick={() => setCurrent((value) => (value + 1) % total)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card/80 text-foreground shadow ring-1 ring-border hover:bg-accent"
            >
              <ChevronRight className="size-4" />
            </button>
          ) : null}
        </div>
        {total > 1 ? (
          <div className="mt-2 text-center text-xs text-muted-foreground">
            {current + 1} / {total}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
