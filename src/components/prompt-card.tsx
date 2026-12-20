import { CircleMinus, CirclePlus, Copy, ImageIcon } from 'lucide-react'

import { useContextMenu } from '@/components/app-context-menu'
import { copyText } from '@/lib/clipboard'
import type { Prompt } from '@/lib/models'
import { cn } from '@/lib/utils'

export function PromptCard({
  prompt,
  selected,
  imageFileName,
  glowing,
  onAddToWorkspace,
  onRemove,
  onSelect,
  onPreview,
}: {
  prompt: Prompt
  selected: boolean
  imageFileName?: string
  glowing?: boolean
  onAddToWorkspace: () => void
  onRemove: () => void
  onSelect: () => void
  onPreview: () => void
}) {
  const menu = useContextMenu([
    { label: '添加到编辑区', run: onAddToWorkspace },
    { label: '复制提示词', run: () => { void copyText(prompt.text) } },
    { label: '预览图片', disabled: !imageFileName, run: onPreview },
    ...(prompt.tagIds.length > 0 ? [{ label: '从当前标签移除', separator: true, run: onRemove }] : []),
  ], '提示词操作')
  return (
    <div
      tabIndex={0}
      {...menu}
      className={cn(
        'relative flex w-full min-w-0 gap-1 rounded-md p-1.5 transition-colors',
        glowing
          ? 'bg-tag-special text-tag-special-foreground ring-2 ring-tag-special-accent ring-inset hover:brightness-105'
          : cn(
              'ring-1 ring-border ring-inset',
              selected
                ? 'bg-tag-selected text-tag-selected-foreground hover:brightness-110'
                : 'bg-tag-unselected text-tag-unselected-foreground hover:brightness-110',
            ),
      )}
    >
      <div className="absolute top-px right-1 flex items-center gap-1">
        {prompt.kind === 'lora' ? (
          <span className="text-[9px] leading-[1.2] font-bold italic">LORA</span>
        ) : null}
        {imageFileName ? <ImageIcon className="size-3 opacity-80" /> : null}
      </div>
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left"
      >
        <span className="w-full truncate text-xs font-bold">{prompt.text}</span>
        <span className="w-full truncate text-[11px] font-light opacity-70">
          {prompt.translation === '' ? prompt.text : prompt.translation}
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-0.5 self-center">
        <button
          type="button"
          aria-label="添加到编辑栏"
          title="添加到编辑栏"
          onClick={onAddToWorkspace}
          className="rounded p-0.5 opacity-75 transition-opacity hover:opacity-100"
        >
          <CirclePlus className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="复制到剪贴板"
          title="复制到剪贴板"
          onClick={() => void copyText(prompt.text)}
          className="rounded p-0.5 opacity-75 transition-opacity hover:opacity-100"
        >
          <Copy className="size-3.5" />
        </button>
        {prompt.tagIds.length > 0 ? (
          <button
            type="button"
            aria-label="从标签中移除提示词"
            title="从标签中移除提示词"
            onClick={onRemove}
            className="rounded p-0.5 opacity-75 transition-opacity hover:opacity-100"
          >
            <CircleMinus className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  )
}
