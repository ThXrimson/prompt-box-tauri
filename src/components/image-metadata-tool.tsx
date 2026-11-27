import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { Copy, ImageUp, Loader2, ScanText } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { copyText } from '@/lib/clipboard'
import { errorMessage } from '@/lib/errors'
import { call } from '@/lib/invoke'
import type { PngMetadata, PngTextChunk } from '@/lib/models'
import { cn } from '@/lib/utils'
import { parseWebuiParameters } from '@/lib/webui-metadata'

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0 B'
  }
  const units = ['B', 'KB', 'MB', 'GB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  return `${size >= 10 || unit === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`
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

function TextBlock({ text }: { text: string }) {
  return (
    <pre className="max-h-40 overflow-y-auto rounded-md bg-secondary/50 p-2 font-mono text-[11px] whitespace-pre-wrap break-all">
      {text || '（空）'}
    </pre>
  )
}

function ChunkBlock({ chunk }: { chunk: PngTextChunk }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        <span className="font-mono text-[11px] text-muted-foreground">{chunk.keyword}</span>
        <CopyButton value={chunk.text} label={`复制 ${chunk.keyword}`} />
      </div>
      <TextBlock text={chunk.text} />
    </div>
  )
}

export function ImageMetadataTool({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [metadata, setMetadata] = useState<PngMetadata | null>(null)
  const requestRef = useRef(0)

  const load = async (path: string) => {
    const request = ++requestRef.current
    setBusy(true)
    setError(null)
    setMetadata(null)
    try {
      const result = await call<PngMetadata>('read_png_metadata', { path })
      if (requestRef.current === request) {
        setMetadata(result)
      }
    } catch (caught) {
      if (requestRef.current === request) {
        setError(errorMessage(caught))
      }
    } finally {
      if (requestRef.current === request) {
        setBusy(false)
      }
    }
  }

  const selectFile = async () => {
    const selected = await openDialog({
      multiple: false,
      filters: [{ name: 'PNG 图片', extensions: ['png'] }],
    })
    if (typeof selected === 'string') {
      await load(selected)
    }
  }

  useEffect(() => {
    if (!open) {
      setDragging(false)
      return
    }
    setError(null)
    let unlisten: (() => void) | undefined
    let cancelled = false
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'enter' || event.payload.type === 'over') {
          setDragging(true)
        } else if (event.payload.type === 'leave') {
          setDragging(false)
        } else if (event.payload.type === 'drop') {
          setDragging(false)
          const first = event.payload.paths[0]
          if (first) {
            void load(first)
          }
        }
      })
      .then((fn) => {
        if (cancelled) {
          fn()
        } else {
          unlisten = fn
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      unlisten?.()
    }
  }, [open])

  const parameters = useMemo(
    () =>
      metadata?.textChunks.find((chunk) => chunk.keyword.toLowerCase() === 'parameters') ?? null,
    [metadata],
  )
  const parsed = useMemo(
    () => (parameters ? parseWebuiParameters(parameters.text) : null),
    [parameters],
  )
  const otherChunks = useMemo(
    () => metadata?.textChunks.filter((chunk) => chunk !== parameters) ?? [],
    [metadata, parameters],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-[80vw] flex-col sm:max-w-[70vw]">
        <DialogHeader>
          <DialogTitle>图片元数据</DialogTitle>
          <DialogDescription>
            解析 Stable Diffusion WebUI（A1111/Forge）写入 PNG 的 parameters 文本块
          </DialogDescription>
        </DialogHeader>

        <button
          type="button"
          disabled={busy}
          onClick={() => void selectFile()}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border px-4 py-6 text-center transition-colors',
            'hover:border-ring/60 hover:bg-accent/40 disabled:cursor-progress',
            dragging && 'border-primary bg-primary/10',
          )}
        >
          {busy ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : (
            <ImageUp className="size-5 text-muted-foreground" />
          )}
          <span className="text-xs font-medium">
            {busy ? '解析中…' : '拖入 PNG，或点击选择'}
          </span>
          <span className="text-[11px] text-muted-foreground">仅在本地读取，不上传</span>
        </button>

        {error ? <p className="text-xs break-all text-destructive">{error}</p> : null}

        {metadata ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span className="max-w-full truncate text-xs font-medium text-foreground">
                {metadata.fileName}
              </span>
              <span>
                {metadata.width} × {metadata.height}
              </span>
              <span>{formatBytes(metadata.fileSize)}</span>
              <span>PNG</span>
            </div>

            {parsed ? (
              <>
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
                      正面提示词
                    </span>
                    <CopyButton value={parsed.positive} />
                  </div>
                  <TextBlock text={parsed.positive} />
                </div>

                {parsed.negative ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
                        负面提示词
                      </span>
                      <CopyButton value={parsed.negative} />
                    </div>
                    <TextBlock text={parsed.negative} />
                  </div>
                ) : null}

                {parsed.settings.length > 0 ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
                        生成参数
                      </span>
                      <CopyButton value={parsed.rawSettings} />
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-md bg-secondary/50 p-2 text-[11px]">
                      {parsed.settings.map((setting, index) => (
                        <div key={`${setting.key}-${index}`} className="contents">
                          <dt className="text-muted-foreground">{setting.key}</dt>
                          <dd className="min-w-0 break-all">{setting.value || '—'}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : null}

                <details className="rounded-md border border-border">
                  <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-muted-foreground">
                    原始 parameters
                  </summary>
                  <div className="space-y-1 border-t border-border p-2">
                    <div className="flex justify-end">
                      <CopyButton value={parameters?.text ?? ''} />
                    </div>
                    <TextBlock text={parameters?.text ?? ''} />
                  </div>
                </details>
              </>
            ) : (
              <div className="rounded-md border border-border bg-secondary/50 p-2 text-xs text-muted-foreground">
                {metadata.textChunks.length === 0
                  ? '该 PNG 没有文本元数据，通常不是 Stable Diffusion WebUI 生成的图片。'
                  : '未找到 parameters 文本块；下方列出了其它文本块。'}
              </div>
            )}

            {otherChunks.length > 0 ? (
              <details className="rounded-md border border-border">
                <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-muted-foreground">
                  其它文本块（{otherChunks.length}）
                </summary>
                <div className="space-y-2 border-t border-border p-2">
                  {otherChunks.map((chunk, index) => (
                    <ChunkBlock key={`${chunk.keyword}-${index}`} chunk={chunk} />
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        ) : null}

        {!metadata && !busy && !error ? (
          <div className="flex items-center justify-center gap-2 py-4 text-[11px] text-muted-foreground">
            <ScanText className="size-3.5" />
            支持 tEXt / iTXt / zTXt 元数据
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
