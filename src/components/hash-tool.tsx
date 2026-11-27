import { Channel } from '@tauri-apps/api/core'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { Copy, ExternalLink, Loader2, RotateCcw, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useCallback, useEffect, useRef, useState } from 'react'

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
import { cn } from '@/lib/utils'

const CIVITAI_SEARCH = 'https://civitai.red/search/models?query='
const HASH_LENGTH = 10

interface HashProgress {
  read: number
  total: number
}

interface HashResult {
  fileName: string
  hash: string
}

function fileNameOf(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0 B'
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  return `${size >= 10 || unit === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`
}

export function HashTool({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState<HashProgress | null>(null)
  const [result, setResult] = useState<HashResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const jobRef = useRef<string | null>(null)
  const url = result ? `${CIVITAI_SEARCH}${result.hash}` : ''

  const compute = useCallback(async (path: string) => {
    const previous = jobRef.current
    if (previous) {
      void call<boolean>('hash_cancel', { jobId: previous }).catch(() => undefined)
    }
    const jobId = crypto.randomUUID()
    jobRef.current = jobId
    setBusy(true)
    setCancelling(false)
    setError(null)
    setResult(null)
    setProgress({ read: 0, total: 0 })

    try {
      const channel = new Channel<HashProgress>()
      channel.onmessage = (payload) => {
        if (jobRef.current === jobId) {
          setProgress(payload)
        }
      }
      const full = await call<string | null>('file_sha256', { path, jobId, onProgress: channel })
      if (jobRef.current !== jobId) {
        return
      }
      if (full === null) {
        setResult(null)
        return
      }
      setResult({
        fileName: fileNameOf(path),
        hash: full.slice(0, HASH_LENGTH).toUpperCase(),
      })
    } catch (caught) {
      if (jobRef.current === jobId) {
        setResult(null)
        setError(errorMessage(caught))
      }
    } finally {
      if (jobRef.current === jobId) {
        jobRef.current = null
        setBusy(false)
        setCancelling(false)
        setProgress(null)
      }
    }
  }, [])

  const cancel = useCallback(async () => {
    const jobId = jobRef.current
    if (!jobId) {
      return
    }
    setCancelling(true)
    try {
      await call<boolean>('hash_cancel', { jobId })
    } catch {
      setCancelling(false)
    }
  }, [])

  const openSearch = useCallback(async () => {
    if (!url) {
      return
    }
    try {
      await openUrl(url)
    } catch (caught) {
      toast.error(`打开浏览器失败：${errorMessage(caught)}`)
    }
  }, [url])

  const selectFile = useCallback(async () => {
    const selected = await openDialog({ multiple: false })
    if (typeof selected === 'string') {
      await compute(selected)
    }
  }, [compute])

  useEffect(() => {
    if (!open) {
      setDragging(false)
      return
    }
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
            void compute(first)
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
  }, [open, compute])

  useEffect(() => {
    if (open) {
      return
    }
    const jobId = jobRef.current
    if (jobId) {
      void call<boolean>('hash_cancel', { jobId }).catch(() => undefined)
    }
  }, [open])

  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.read / progress.total) * 100))
      : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>文件 SHA256</DialogTitle>
          <DialogDescription>拖入或选择文件，取 SHA256 前 10 位到 Civitai 搜索</DialogDescription>
        </DialogHeader>

        <button
          type="button"
          disabled={busy}
          onClick={() => void selectFile()}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border px-4 py-8 text-center transition-colors',
            'hover:border-ring/60 hover:bg-accent/40 disabled:cursor-progress',
            dragging && 'border-primary bg-primary/10',
          )}
        >
          {busy ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : (
            <Upload className="size-5 text-muted-foreground" />
          )}
          <span className="text-xs font-medium">{busy ? '计算中…' : '拖入文件，或点击选择'}</span>
          <span className="text-[11px] text-muted-foreground">支持大文件，流式计算，不占用内存</span>
        </button>

        {busy ? (
          <div className="space-y-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-150"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="min-w-0 truncate">
                {percent}% · {formatBytes(progress?.read ?? 0)}
                {progress && progress.total > 0 ? ` / ${formatBytes(progress.total)}` : ''}
              </span>
              <Button
                size="xs"
                variant="ghost"
                disabled={cancelling}
                onClick={() => void cancel()}
              >
                {cancelling ? '取消中…' : '取消计算'}
              </Button>
            </div>
          </div>
        ) : null}

        {error ? <p className="text-[11px] break-all text-destructive">{error}</p> : null}

        {result ? (
          <div className="space-y-2 rounded-lg border border-border bg-secondary/50 p-2.5">
            <div className="truncate text-xs font-medium" title={result.fileName}>
              {result.fileName}
            </div>
            <div className="font-mono text-sm tracking-wide">{result.hash}</div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => void openSearch()}>
                <ExternalLink />
                在 Civitai 搜索
              </Button>
              <Button size="sm" variant="outline" onClick={() => void copyText(url)}>
                <Copy />
                复制链接
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void selectFile()}
              >
                <RotateCcw />
                换一个
              </Button>
            </div>
            <div className="font-mono text-[10px] break-all text-muted-foreground">{url}</div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
