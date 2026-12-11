'use client'

import { useTranslations } from 'next-intl'
import Image from 'next/image'
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react'
import { photoObjectPosition } from '@/lib/photo'
import { cn } from './cn'

export type GalleryImage = {
  src: string
  // Obrigatorio: descricao da foto para leitores de tela.
  alt: string
  // Ponto de foco (0-100) do recorte 3:4; ausente = centro.
  focusX?: number
  focusY?: number
}

type GalleryProps = {
  images: GalleryImage[]
  className?: string
}

const SWIPE_MIN_PX = 40

// Galeria: foto principal + miniaturas. Teclado (setas, Home, End na area da foto),
// toque (arrastar na horizontal) e botoes anterior/proxima.
export function Gallery({ images, className }: GalleryProps) {
  const t = useTranslations('Gallery')
  const [index, setIndex] = useState(0)
  const startX = useRef<number | null>(null)
  const total = images.length

  if (total === 0) return null

  const go = (next: number) => setIndex((next + total) % total)
  const current = images[index]

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'ArrowRight') go(index + 1)
    else if (event.key === 'ArrowLeft') go(index - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(total - 1)
    else return
    event.preventDefault()
  }

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    startX.current = event.clientX
  }
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (startX.current === null) return
    const delta = event.clientX - startX.current
    startX.current = null
    if (Math.abs(delta) < SWIPE_MIN_PX) return
    go(delta < 0 ? index + 1 : index - 1)
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('label')}
      className={cn('flex flex-col gap-3', className)}
    >
      <div
        role="group"
        tabIndex={0}
        aria-label={t('position', { index: index + 1, total })}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          startX.current = null
        }}
        className="relative aspect-[3/4] touch-pan-y select-none overflow-hidden rounded-lg bg-secondary/50"
      >
        <Image
          key={current.src}
          src={current.src}
          alt={current.alt}
          fill
          sizes="(min-width: 1024px) 560px, 100vw"
          draggable={false}
          className="object-cover"
          style={{ objectPosition: photoObjectPosition(current) }}
          priority={index === 0}
        />
        {total > 1 && (
          <>
            <button
              type="button"
              aria-label={t('previous')}
              onClick={() => go(index - 1)}
              className="absolute left-2 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-text shadow-card hover:bg-surface"
            >
              <span aria-hidden="true">‹</span>
            </button>
            <button
              type="button"
              aria-label={t('next')}
              onClick={() => go(index + 1)}
              className="absolute right-2 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-text shadow-card hover:bg-surface"
            >
              <span aria-hidden="true">›</span>
            </button>
          </>
        )}
      </div>

      {total > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {images.map((image, i) => (
            <li key={image.src} className="shrink-0">
              <button
                type="button"
                aria-label={t('thumbnail', { index: i + 1, total })}
                aria-current={i === index ? 'true' : undefined}
                onClick={() => setIndex(i)}
                className={cn(
                  'relative block aspect-[3/4] w-14 overflow-hidden rounded-md border-2 sm:w-16',
                  i === index ? 'border-primary' : 'border-transparent'
                )}
              >
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  sizes="80px"
                  className="object-cover"
                  style={{ objectPosition: photoObjectPosition(image) }}
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
