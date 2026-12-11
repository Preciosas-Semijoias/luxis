'use client'

import type { ComponentProps } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/**
 * Campo de texto de várias linhas para o `FormField` (textarea do shadcn).
 * Cresce com o conteúdo (field-sizing) a partir de `rows` linhas. Com
 * `maxLength`, mostra o contador `n/máx` abaixo do campo.
 */
export function FormTextarea({
  className,
  rows = 3,
  maxLength,
  value,
  ...props
}: ComponentProps<typeof Textarea>) {
  const length = typeof value === 'string' ? value.length : 0
  return (
    <div className="flex flex-col gap-1">
      <Textarea
        rows={rows}
        maxLength={maxLength}
        value={value}
        className={cn('resize-none', className)}
        {...props}
      />
      {maxLength ? (
        <span
          aria-hidden="true"
          className="text-muted-foreground self-end text-xs tabular-nums"
        >
          {length}/{maxLength}
        </span>
      ) : null}
    </div>
  )
}
