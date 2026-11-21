import { Star } from 'lucide-react'
import { useState } from 'react'

import { cn } from '@/lib/utils'

const STARS = Array.from({ length: 10 }, (_, index) => index + 1)

export function Rate({
  value,
  onChange,
  className,
}: {
  value: number
  onChange: (value: number) => void
  className?: string
}) {
  const [hover, setHover] = useState(0)
  const shown = hover > 0 ? hover : value

  return (
    <div
      className={cn('flex items-center gap-0.5', className)}
      onMouseLeave={() => setHover(0)}
      role="group"
      aria-label="评分"
    >
      {STARS.map((star) => (
        <button
          key={star}
          type="button"
          aria-label={`${star} 星`}
          aria-pressed={star <= value}
          onMouseEnter={() => setHover(star)}
          onClick={() => onChange(star === value ? 0 : star)}
          className="rounded p-0.5 transition-transform hover:scale-110"
        >
          <Star
            className={cn(
              'size-3.5',
              star <= shown ? 'fill-tag-special text-tag-special' : 'text-muted-foreground/35',
            )}
          />
        </button>
      ))}
    </div>
  )
}
