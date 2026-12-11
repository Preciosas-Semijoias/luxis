import type { ComponentPropsWithoutRef } from 'react'
import { cn } from './cn'

export function Card({ className, ...rest }: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-border bg-surface shadow-card',
        className
      )}
      {...rest}
    />
  )
}

export function CardBody({
  className,
  ...rest
}: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      className={cn('flex flex-col gap-2 p-4 sm:p-5', className)}
      {...rest}
    />
  )
}
