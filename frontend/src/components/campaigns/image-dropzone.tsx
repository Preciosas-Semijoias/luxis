'use client'

import { useId, useRef, useState } from 'react'
import { ImagePlus, Loader2, Move, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { FocusPickerDialog } from '@/components/models/focus-picker-dialog'
import { Button } from '@/components/ui/button'
import { useMediaUpload } from '@/hooks/use-media-upload'
import { photoObjectPosition, readImageSize, thumbUrl } from '@/lib/photo'
import { cn } from '@/lib/utils'

export type DropzoneImage = { url: string; focusX: number; focusY: number }

type Props = {
  value: DropzoneImage | null
  onChange: (next: DropzoneImage | null) => void
  label: string
  /** Tamanho recomendado em pixels; abaixo dele só avisa (não bloqueia). */
  recommendedSize?: { width: number; height: number }
  /** Formato da miniatura: celular/retrato, largo (banner) ou quadrado. */
  shape?: 'portrait' | 'wide' | 'square'
  /** Sem ponto de foco (imagem da home usa o centro). */
  focusable?: boolean
  accept?: string
  disabled?: boolean
  className?: string
}

const ACCEPT = 'image/jpeg,image/png,image/webp'
const SHAPE_CLASS = {
  portrait: 'aspect-[4/5] w-36',
  wide: 'aspect-[3/1] w-full max-w-sm',
  square: 'aspect-square w-36'
} as const
const FOCUS_CROP = {
  portrait: 'aspect-[4/5] w-32',
  wide: 'aspect-[3/1] w-56',
  square: 'aspect-square w-32'
} as const

/**
 * Área de imagem da campanha: arrastar e soltar **ou** clicar. Envia direto ao
 * S3 pela política de campanha e devolve a URL pública. Tipo/tamanho fora da
 * política são recusados antes de chamar a rede; resolução abaixo da
 * recomendada só gera um aviso.
 */
export function ImageDropzone({
  value,
  onChange,
  label,
  recommendedSize,
  shape = 'wide',
  focusable = true,
  accept = ACCEPT,
  disabled,
  className
}: Props) {
  const t = useTranslations('Campaigns.dropzone')
  const { upload, uploading } = useMediaUpload('campaign')
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [focusOpen, setFocusOpen] = useState(false)

  async function handle(file: File | undefined) {
    if (!file || disabled) return
    setError(null)
    setWarning(null)
    try {
      const [url] = await upload([file])
      onChange({ url, focusX: 50, focusY: 50 })
      if (recommendedSize) {
        try {
          const size = await readImageSize(file)
          if (
            size.width < recommendedSize.width ||
            size.height < recommendedSize.height
          ) {
            setWarning(
              t('lowResolution', {
                width: recommendedSize.width,
                height: recommendedSize.height
              })
            )
          }
        } catch {
          // Sem leitura de tamanho: segue sem aviso.
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('uploadError'))
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div
        data-testid="dropzone"
        data-over={over || undefined}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          void handle(e.dataTransfer?.files?.[0])
        }}
        className={cn(
          'relative flex items-center justify-center overflow-hidden rounded-lg border border-dashed',
          SHAPE_CLASS[shape],
          over && 'border-primary bg-primary/5',
          disabled && 'opacity-60'
        )}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- miniatura de admin
          <img
            src={thumbUrl(value.url)}
            alt={label}
            className="size-full object-cover"
            style={{ objectPosition: photoObjectPosition(value) }}
          />
        ) : (
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => input.current?.click()}
            className="text-muted-foreground flex size-full min-h-11 flex-col items-center justify-center gap-1 p-2 text-center text-xs"
          >
            {uploading ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <ImagePlus className="size-5" />
            )}
            <span>{uploading ? t('uploading') : t('prompt')}</span>
          </button>
        )}
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={accept}
          aria-label={label}
          className="sr-only"
          tabIndex={-1}
          disabled={disabled}
          onChange={(e) => {
            void handle(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>

      {value && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || uploading}
            onClick={() => input.current?.click()}
          >
            <ImagePlus />
            {t('replace')}
          </Button>
          {focusable && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => setFocusOpen(true)}
            >
              <Move />
              {t('focus')}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => {
              setWarning(null)
              onChange(null)
            }}
          >
            <Trash2 />
            {t('remove')}
          </Button>
        </div>
      )}

      {recommendedSize && !warning && !error && (
        <p className="text-muted-foreground text-xs">
          {t('recommended', {
            width: recommendedSize.width,
            height: recommendedSize.height
          })}
        </p>
      )}
      {warning && (
        <p role="status" className="text-badge-text-5 text-xs">
          {warning}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}

      {value && focusable && (
        <FocusPickerDialog
          open={focusOpen}
          image={{ url: value.url, focusX: value.focusX, focusY: value.focusY }}
          crop={{
            className: FOCUS_CROP[shape],
            hint: t('focusHint'),
            preview: t('focusPreview')
          }}
          onSave={(focus) => {
            onChange({ ...value, ...focus })
            setFocusOpen(false)
          }}
          onClose={() => setFocusOpen(false)}
        />
      )}
    </div>
  )
}
