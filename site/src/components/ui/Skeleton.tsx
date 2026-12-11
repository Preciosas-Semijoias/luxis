import type { ComponentPropsWithoutRef } from 'react'
import { cn } from './cn'

// Bloco de carregamento: decorativo (aria-hidden) e sem animacao com
// prefers-reduced-motion (motion-safe so anima quando o usuario nao pediu menos movimento).
export function Skeleton({
  className,
  ...rest
}: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'rounded-md bg-secondary/70 motion-safe:animate-pulse',
        className
      )}
      {...rest}
    />
  )
}
