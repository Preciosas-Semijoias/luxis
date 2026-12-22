import { Gem } from 'lucide-react'
import { Thumb } from '@/components/ui/thumb'
import { cn } from '@/lib/utils'

/** Foto pequena do modelo, ou um ícone quando não há. Decorativa: o nome vem ao lado. */
export function ModelThumb({
  src,
  className
}: {
  src?: string | null
  className?: string
}) {
  return src ? (
    <Thumb
      src={src}
      alt=""
      className={cn('ring-border shrink-0 rounded-md ring-1', className)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        'bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-md',
        className
      )}
    >
      <Gem className="size-4" />
    </span>
  )
}
