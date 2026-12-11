import { type ComponentProps, useState } from 'react'
import { thumbUrl } from '@/lib/photo'
import { cn } from '@/lib/utils'

/**
 * Miniatura do admin. Mostra a variante pequena (`<uuid>-thumb.webp`, gerada no
 * envio) derivada da URL do original; se ela não existir (foto antiga ou
 * falha no envio) cai no original, uma vez só. Carrega sob demanda e
 * decodifica fora da thread principal; `width`/`height` reservam o espaço
 * (sem salto de layout) e o tamanho visível vem das classes.
 */
export function Thumb({
  width = 96,
  height = 96,
  className,
  alt,
  src,
  onError,
  ...props
}: Omit<ComponentProps<'img'>, 'loading' | 'decoding'> & { alt: string }) {
  const [failedSrc, setFailedSrc] = useState<typeof src>()
  const useOriginal = failedSrc === src
  const derived = typeof src === 'string' ? thumbUrl(src) : src
  return (
    <img
      width={width}
      height={height}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={cn('object-cover', className)}
      src={useOriginal ? src : derived}
      onError={(event) => {
        if (!useOriginal && derived !== src) setFailedSrc(src)
        onError?.(event)
      }}
      {...props}
    />
  )
}
