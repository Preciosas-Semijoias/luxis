'use client'

import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Crosshair, ImagePlus, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Thumb } from '@/components/ui/thumb'
import { Button } from '@/components/ui/button'
import { FocusPickerDialog } from '@/components/models/focus-picker-dialog'
import {
  isLowResolution,
  photoObjectPosition,
  readImageSize
} from '@/lib/photo'

export const MAX_GALLERY_IMAGES = 10

export type GalleryImage = {
  url: string
  alt?: string
  focusX?: number
  focusY?: number
}

/** Move o item de `from` para `to` (índices já validados pelo chamador). */
export function moveImage<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length || from === to) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

type CatalogGalleryProps = {
  images: GalleryImage[]
  onChange: (images: GalleryImage[]) => void
  /** Envia os arquivos escolhidos (S3) e devolve as URLs. */
  onUpload: (files: File[]) => Promise<string[]>
  uploading?: boolean
  disabled?: boolean
}

/**
 * Galeria do catálogo: até 10 fotos, a primeira é a principal. A ordem muda
 * pelos botões subir/descer (funciona bem no toque, sem arrastar).
 */
export function CatalogGallery({
  images,
  onChange,
  onUpload,
  uploading,
  disabled
}: CatalogGalleryProps) {
  const t = useTranslations('CatalogAdmin.gallery')
  const inputRef = useRef<HTMLInputElement>(null)
  const full = images.length >= MAX_GALLERY_IMAGES
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const [lowRes, setLowRes] = useState(0)

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(
      0,
      MAX_GALLERY_IMAGES - images.length
    )
    e.target.value = ''
    if (files.length === 0) return
    // Aviso de resolução: só informa, nunca bloqueia o envio.
    const sizes = await Promise.all(
      files.map((file) => readImageSize(file).catch(() => null))
    )
    setLowRes(sizes.filter((size) => size && isLowResolution(size)).length)
    const urls = await onUpload(files)
    if (urls.length > 0) {
      onChange([...images, ...urls.map((url) => ({ url }))])
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        {t('count', { count: images.length, max: MAX_GALLERY_IMAGES })}
      </p>
      {images.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">
          {t('empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={t('listLabel')}>
          {images.map((image, index) => (
            <li
              key={`${image.url}-${index}`}
              className="flex items-center gap-2 rounded-lg border p-2"
            >
              <div className="bg-secondary/50 aspect-[3/4] w-12 shrink-0 overflow-hidden rounded-md">
                <Thumb
                  src={image.url}
                  alt={image.alt || t('photoAlt', { position: index + 1 })}
                  width={96}
                  height={128}
                  className="size-full"
                  style={{ objectPosition: photoObjectPosition(image) }}
                />
              </div>
              <div className="min-w-0 flex-1 text-sm">
                {index === 0 ? (
                  <span className="font-medium">{t('main')}</span>
                ) : (
                  <span className="text-muted-foreground">
                    {t('position', { position: index + 1 })}
                  </span>
                )}
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-10"
                aria-label={t('adjustFocus', { position: index + 1 })}
                disabled={disabled}
                onClick={() => setFocusIndex(index)}
              >
                <Crosshair />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-10"
                aria-label={t('moveUp', { position: index + 1 })}
                disabled={disabled || index === 0}
                onClick={() => onChange(moveImage(images, index, index - 1))}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-10"
                aria-label={t('moveDown', { position: index + 1 })}
                disabled={disabled || index === images.length - 1}
                onClick={() => onChange(moveImage(images, index, index + 1))}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-10"
                aria-label={t('remove', { position: index + 1 })}
                disabled={disabled}
                onClick={() =>
                  onChange(images.filter((_, current) => current !== index))
                }
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {lowRes > 0 && (
        <p role="status" className="text-sm text-amber-600">
          {t('lowRes', { count: lowRes })}
        </p>
      )}
      {focusIndex !== null && images[focusIndex] && (
        <FocusPickerDialog
          open
          image={images[focusIndex]}
          onClose={() => setFocusIndex(null)}
          onSave={(focus) => {
            onChange(
              images.map((image, i) =>
                i === focusIndex ? { ...image, ...focus } : image
              )
            )
            setFocusIndex(null)
          }}
        />
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="gallery-file-input"
        onChange={handleFiles}
      />
      <Button
        type="button"
        variant="outline"
        disabled={disabled || uploading || full}
        onClick={() => inputRef.current?.click()}
      >
        <ImagePlus />
        {full ? t('full') : uploading ? t('uploading') : t('add')}
      </Button>
    </div>
  )
}
