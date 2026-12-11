'use client'
import { type ReactNode, useState } from 'react'
import Image from 'next/image'
import { photoObjectPosition } from '@/lib/photo'
import { cn } from './cn'

export type ProductPhotoImage = {
  url: string
  alt: string | null
  focusX: number
  focusY: number
}

type ProductPhotoProps = {
  image: ProductPhotoImage | undefined
  fallbackAlt: string
  sizes: string
  priority?: boolean
  // Contêiner (largura, arredondamento, etc.).
  className?: string
  // Classes da <img> (ex.: transição de hover).
  imageClassName?: string
  // Camadas extras dentro do contêiner (ex.: segunda foto no hover).
  children?: ReactNode
}

// Foto da peça sempre em 3:4: o recorte é feito na exibição (object-cover) pelo
// ponto de foco da imagem; nunca estica. Sem imagem, placeholder 3:4.
export function ProductPhoto({
  image,
  fallbackAlt,
  sizes,
  priority,
  className,
  imageClassName,
  children
}: ProductPhotoProps) {
  // Imagem que não carrega (link quebrado) cai no mesmo placeholder 3:4.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const broken = image !== undefined && failedUrl === image.url
  return (
    <div
      className={cn(
        'relative aspect-[3/4] overflow-hidden bg-secondary/50',
        className
      )}
    >
      {image && !broken ? (
        <Image
          src={image.url}
          alt={image.alt || fallbackAlt}
          fill
          priority={priority}
          sizes={sizes}
          draggable={false}
          onError={() => setFailedUrl(image.url)}
          className={cn('object-cover', imageClassName)}
          style={{ objectPosition: photoObjectPosition(image) }}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-muted">
          Sem foto
        </div>
      )}
      {children}
    </div>
  )
}
