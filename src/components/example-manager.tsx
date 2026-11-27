import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ExampleView } from '@/components/example-view'
import { ImageSourceDialog } from '@/components/image-source-dialog'
import { Pagination } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getThumbnailUrl } from '@/lib/image-url'
import type { Example } from '@/lib/models'
import { useDataStore } from '@/store/data'

const PAGE_SIZE = 10

export function ExampleManager({
  exampleIds,
  promptId,
  modelId,
  onAttach,
}: {
  exampleIds: string[]
  promptId?: string
  modelId?: string
  /** Returns false when the owner update failed; the example stays unattached. */
  onAttach: (exampleId: string) => Promise<boolean>
}) {
  const examples = useDataStore((state) => state.examples)
  const images = useDataStore((state) => state.images)

  const [candidateOpen, setCandidateOpen] = useState(false)
  const [candidatePage, setCandidatePage] = useState(1)
  const [imageTarget, setImageTarget] = useState<Example | null>(null)

  const linkedExamples = useMemo(
    () =>
      exampleIds
        .map((id) => examples.find((item) => item.id === id))
        .filter((item): item is Example => item !== undefined),
    [exampleIds, examples],
  )

  const candidates = useMemo(() => {
    const linked = new Set(exampleIds)
    return examples.filter((item) => !linked.has(item.id) && item.imageIds.length > 0)
  }, [examples, exampleIds])

  const pageCount = Math.max(1, Math.ceil(candidates.length / PAGE_SIZE))
  const visibleCandidates = candidates.slice(
    (candidatePage - 1) * PAGE_SIZE,
    candidatePage * PAGE_SIZE,
  )

  const attach = async (exampleId: string): Promise<boolean> => {
    try {
      if (!(await onAttach(exampleId))) {
        throw new Error('attach failed')
      }
      toast.success('添加示例成功')
      return true
    } catch {
      toast.error('添加示例失败')
      return false
    }
  }

  const addExample = async () => {
    try {
      const example = await useDataStore.getState().example.create({})
      await attach(example.id)
    } catch {
      toast.error('添加示例失败')
    }
  }

  const addImageExample = async () => {
    try {
      const example = await useDataStore.getState().example.create({})
      if (await attach(example.id)) {
        setImageTarget(example)
      }
    } catch {
      toast.error('添加示例失败')
    }
  }

  const linkExisting = async (exampleId: string) => {
    if (await attach(exampleId)) {
      setCandidateOpen(false)
    }
  }

  return (
    <>
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground">示例</span>
          <Button variant="outline" size="xs" onClick={() => void addExample()}>
            <Plus />
            添加示例
          </Button>
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              setCandidatePage(1)
              setCandidateOpen(true)
            }}
          >
            <Plus />
            从已有示例添加
          </Button>
          <Button variant="outline" size="xs" onClick={() => void addImageExample()}>
            <Plus />
            添加示例图片
          </Button>
        </div>

        {linkedExamples.length === 0 ? (
          <EmptyState icon={Plus} title="暂无示例" description="点击上方按钮添加示例" />
        ) : (
          <div className="space-y-2">
            {linkedExamples.map((example) => (
              <ExampleView
                key={example.id}
                exampleId={example.id}
                promptId={promptId}
                modelId={modelId}
              />
            ))}
          </div>
        )}
      </div>

      <Dialog open={candidateOpen} onOpenChange={setCandidateOpen}>
        <DialogContent className="flex h-[80vh] max-w-[80vw] flex-col sm:max-w-[80vw]">
          <DialogHeader>
            <DialogTitle>从已有示例添加</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border p-1">
            {visibleCandidates.length === 0 ? (
              <EmptyState icon={Plus} title="没有可添加的示例" description="示例需要包含图片" />
            ) : (
              <div className="grid grid-cols-4 gap-1">
                {visibleCandidates.map((example) => {
                  const image = images.find((item) => item.id === example.imageIds[0])
                  return (
                    <button
                      key={example.id}
                      type="button"
                      onClick={() => void linkExisting(example.id)}
                      className="overflow-hidden rounded-md border border-border transition-shadow hover:shadow-lg"
                    >
                      {image ? (
                        <img
                          src={getThumbnailUrl(image.fileName, 480)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="aspect-square w-full object-contain"
                        />
                      ) : (
                        <div className="flex aspect-square items-center justify-center bg-secondary text-[11px] text-muted-foreground">
                          无图片
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <div className="flex justify-center">
            <Pagination page={candidatePage} pageCount={pageCount} onChange={setCandidatePage} />
          </div>
        </DialogContent>
      </Dialog>

      <ImageSourceDialog
        open={imageTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setImageTarget(null)
          }
        }}
        onConfirm={async (image) => {
          if (!imageTarget) {
            return
          }
          const current = useDataStore
            .getState()
            .examples.find((item) => item.id === imageTarget.id)
          if (!current) {
            return
          }
          await useDataStore.getState().example.update({
            id: current.id,
            imageIds: [...current.imageIds, image.id],
          })
        }}
      />
    </>
  )
}
