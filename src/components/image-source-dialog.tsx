import { readImage } from '@tauri-apps/plugin-clipboard-manager'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { ClipboardPaste, ImagePlus, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ClipboardEvent } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'
import type { Image as ImageModel } from '@/lib/models'
import { useDataStore } from '@/store/data'

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif']

export function ImageSourceDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (image: ImageModel) => void | Promise<void>
}) {
  const [path, setPath] = useState('')
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [sourceLabel, setSourceLabel] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setPath('')
      setDataUrl(null)
      setSourceLabel('')
      setBusy(false)
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    let unlisten: (() => void) | undefined
    let cancelled = false
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'drop') {
          const first = event.payload.paths[0]
          if (first) {
            setDataUrl(null)
            setSourceLabel('')
            setPath(first)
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

  const pickFile = async () => {
    const selected = await openDialog({
      multiple: false,
      directory: false,
      filters: [{ name: '图片', extensions: IMAGE_EXTENSIONS }],
    })
    if (typeof selected === 'string') {
      setDataUrl(null)
      setSourceLabel('')
      setPath(selected)
    }
  }

  const handlePaste = async (event: ClipboardEvent<HTMLDivElement>) => {
    const text = event.clipboardData.getData('text')
    if (text.trim().length > 0) {
      setDataUrl(null)
      setSourceLabel('')
      setPath(text.trim())
      return
    }
    try {
      const clipboardImage = await readImage()
      const { width, height } = await clipboardImage.size()
      const rgba = await clipboardImage.rgba()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) {
        throw new Error('canvas unavailable')
      }
      context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0)
      setPath('')
      setDataUrl(canvas.toDataURL('image/png'))
      setSourceLabel('剪贴板图片')
    } catch {
      toast.warning('剪贴板中没有图片')
    }
  }

  const submit = async () => {
    if (busy) {
      return
    }
    if (!dataUrl && path.trim().length === 0) {
      toast.warning('请输入图片地址或选择图片')
      return
    }
    setBusy(true)
    try {
      const image = dataUrl
        ? await useDataStore.getState().image.createFromDataUrl(dataUrl)
        : await useDataStore.getState().image.create(path.trim())
      await onConfirm(image)
      onOpenChange(false)
    } catch (error) {
      toast.error(errorMessage(error) || '添加图片失败，请检查路径或格式是否正确')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>添加图片</DialogTitle>
          <DialogDescription>支持图片 URL、本地路径、拖拽或直接粘贴</DialogDescription>
        </DialogHeader>
        <div className="space-y-2" onPaste={(event) => void handlePaste(event)}>
          <div className="flex gap-1.5">
            <Input
              autoFocus
              value={dataUrl ? sourceLabel : path}
              placeholder="https://... 或 D:\图片\1.png"
              onChange={(event) => {
                setDataUrl(null)
                setSourceLabel('')
                setPath(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void submit()
                }
              }}
            />
            <Button variant="outline" size="sm" onClick={() => void pickFile()}>
              <ImagePlus />
              选择图片
            </Button>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-3 text-[11px] text-muted-foreground">
            <ClipboardPaste className="size-3.5" />
            <span>可在此处粘贴（Ctrl+V）剪贴板图片，或将图片文件拖入窗口</span>
          </div>
          {dataUrl ? (
            <img
              src={dataUrl}
              alt=""
              className="max-h-48 w-full rounded-md border border-border object-contain"
            />
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button size="sm" disabled={busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            添加
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
