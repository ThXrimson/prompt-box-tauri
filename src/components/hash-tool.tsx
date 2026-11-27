import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { ExternalLink, Loader2, RotateCcw, Upload } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { errorMessage } from '@/lib/errors'
import { call } from '@/lib/invoke'
import { cn } from '@/lib/utils'

const CIVITAI_SEARCH = 'https://civitai.red/search/models?query='
const HASH_LENGTH = 10

interface HashResult {
  fileName: string
  hash: string
}

function fileNameOf(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

export function HashTool({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [result, setResult] = useState<HashResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const compute = useCallback(async (path: string) => {
    setBusy(true)
    setError(null)
    try {
      const full = await call<string>('file_sha256', { path })
      setResult({
        fileName: fileNameOf(path),
        hash: full.slice(0, HASH_LENGTH).toUpperCase(),
      })
    } catch (caught) {
      setResult(null)
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }, [])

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

  const url = result ? `${CIVITAI_SEARCH}${result.hash}` : ''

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

        {error ? <p className="text-[11px] break-all text-destructive">{error}</p> : null}

        {result ? (
          <div className="space-y-2 rounded-lg border border-border bg-secondary/50 p-2.5">
            <div className="truncate text-xs font-medium" title={result.fileName}>
              {result.fileName}
            </div>
            <div className="font-mono text-sm tracking-wide">{result.hash}</div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => void openUrl(url)}>
                <ExternalLink />
                在 Civitai 搜索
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
