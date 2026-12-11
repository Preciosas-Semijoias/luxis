'use client'

import { useEffect, useState } from 'react'
import imageCompression from 'browser-image-compression'
import { Clock, Hash } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { z } from 'zod'
import {
  FormCheckboxCard,
  FormChoiceGroup,
  FormDatePicker,
  FormField,
  FormFieldLayout,
  FormInput,
  FormRow,
  FormShell
} from '@/components/form'
import {
  CatalogGallery,
  type GalleryImage
} from '@/components/models/catalog-gallery'
import { useMediaUpload } from '@/hooks/use-media-upload'
import {
  catalogErrorMessage,
  useSaveProductModelCatalog
} from '@/hooks/use-product-model-catalog'
import type { ProductModel } from '@/lib/api-types'
import { scheduledAt } from '@/lib/catalog-schedule'

type CatalogDialogProps = {
  model?: ProductModel
  isOpen: boolean
  onClose: () => void
}

export type PublishWhen = 'now' | 'schedule'

export type CatalogFormValues = {
  published: boolean
  /** Só vale com `published`: publicar já ou numa data futura. */
  when: PublishWhen
  /** Dia do agendamento (ISO) e hora local "HH:mm". */
  scheduleDate: string
  scheduleTime: string
  featured: boolean
  sortOrder: string
  images: GalleryImage[]
}

/** Esquema do formulário: publicar exige ao menos uma foto (R6); agendar exige data futura. */
export function catalogSchema(
  messages: {
    needsPhoto: string
    invalidOrder: string
    needsDate?: string
    pastDate?: string
  },
  now: () => Date = () => new Date()
) {
  return z
    .object({
      published: z.boolean(),
      when: z.enum(['now', 'schedule']),
      scheduleDate: z.string(),
      scheduleTime: z.string(),
      featured: z.boolean(),
      sortOrder: z
        .string()
        .regex(/^\d{1,7}$/, messages.invalidOrder)
        .refine((v) => Number(v) <= 1_000_000, messages.invalidOrder),
      images: z
        .array(
          z.object({
            url: z.string().min(1),
            alt: z.string().optional(),
            focusX: z.number().int().min(0).max(100).optional(),
            focusY: z.number().int().min(0).max(100).optional()
          })
        )
        .max(10)
    })
    .refine((v) => !v.published || v.images.length > 0, {
      message: messages.needsPhoto,
      path: ['published']
    })
    .superRefine((v, ctx) => {
      if (!v.published || v.when !== 'schedule') return
      const at = scheduledAt(v)
      if (!at) {
        ctx.addIssue({
          code: 'custom',
          message: messages.needsDate ?? 'Escolha a data e a hora.',
          path: ['scheduleDate']
        })
      } else if (at.getTime() <= now().getTime()) {
        ctx.addIssue({
          code: 'custom',
          message: messages.pastDate ?? 'A data precisa estar no futuro.',
          path: ['scheduleDate']
        })
      }
    })
}

const pad = (n: number) => String(n).padStart(2, '0')

const valuesOf = (
  model?: ProductModel,
  now: Date = new Date()
): CatalogFormValues => {
  const at = model?.publishedAt ? new Date(model.publishedAt) : null
  const scheduled = at !== null && at.getTime() > now.getTime()
  return {
    ...baseValues(model),
    when: scheduled ? 'schedule' : 'now',
    scheduleDate: scheduled ? at.toISOString() : '',
    scheduleTime: scheduled
      ? `${pad(at.getHours())}:${pad(at.getMinutes())}`
      : '09:00'
  }
}

const baseValues = (model?: ProductModel) => ({
  published: Boolean(model?.publishedAt),
  featured: model?.isFeatured ?? false,
  sortOrder: String(model?.sortOrder ?? 0),
  images: (model?.images ?? []).map((image) => ({
    url: image.url,
    ...(image.alt ? { alt: image.alt } : {}),
    focusX: image.focusX,
    focusY: image.focusY
  }))
})

/**
 * O que enviar da publicação: nada se não mudou; senão `published` (e
 * `publishAt` quando agendada). Trocar "agendada" por "agora" reenvia
 * `published: true` sem data, o que publica já.
 */
export function publicationChange(
  values: CatalogFormValues,
  before: CatalogFormValues
): { published?: boolean; publishAt?: string } {
  if (!values.published) {
    return before.published ? { published: false } : {}
  }
  if (values.when === 'schedule') {
    const at = scheduledAt(values)
    const was = scheduledAt(before)
    const same =
      before.published &&
      before.when === 'schedule' &&
      at &&
      was &&
      at.getTime() === was.getTime()
    return at && !same ? { published: true, publishAt: at.toISOString() } : {}
  }
  const wasPending = before.published && before.when === 'schedule'
  return !before.published || wasPending ? { published: true } : {}
}

async function compressImage(file: File): Promise<File> {
  return imageCompression(file, {
    maxWidthOrHeight: 2400,
    initialQuality: 0.85,
    useWebWorker: true
  })
}

/**
 * Catálogo de um modelo (só admin): publicação, destaque, ordem, galeria e
 * prévia do slug (somente leitura; o backend gera).
 */
export function CatalogDialog({ model, isOpen, onClose }: CatalogDialogProps) {
  const t = useTranslations('CatalogAdmin')
  const form = useForm<CatalogFormValues>({
    resolver: zodResolver(
      catalogSchema({
        needsPhoto: t('publishNeedsPhoto'),
        invalidOrder: t('invalidOrder'),
        needsDate: t('scheduleNeedsDate'),
        pastDate: t('schedulePast')
      })
    ),
    defaultValues: valuesOf(model)
  })
  const { save } = useSaveProductModelCatalog()
  const { upload, uploading } = useMediaUpload()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen && model) {
      form.reset(valuesOf(model))
      setError(null)
    }
  }, [model, isOpen, form])

  if (!model) return null
  const current = model

  const images = form.watch('images')
  const noPhoto = images.length === 0
  const published = form.watch('published')
  const when = form.watch('when')
  const initial = valuesOf(current)
  // Já no ar (data passada): "Agora" soaria como nova publicação.
  const live = initial.published && initial.when === 'now'

  async function uploadFiles(files: File[]) {
    setError(null)
    try {
      const compressed = await Promise.all(files.map(compressImage))
      return await upload(compressed)
    } catch {
      setError(t('uploadError'))
      return []
    }
  }

  async function submit(values: CatalogFormValues) {
    const before = valuesOf(current)
    const imagesChanged =
      JSON.stringify(values.images) !== JSON.stringify(before.images)
    const order = Number(values.sortOrder)
    try {
      await save(current.id, {
        ...(imagesChanged ? { images: values.images } : {}),
        ...publicationChange(values, before),
        ...(values.featured !== before.featured
          ? { featured: values.featured }
          : {}),
        ...(order !== Number(before.sortOrder) ? { sortOrder: order } : {})
      })
    } catch (err) {
      setError(catalogErrorMessage(err, t('saveError')))
      return
    }
    toast.success(t('saved'))
    onClose()
  }

  return (
    <FormShell
      variant="sheet"
      open={isOpen}
      onClose={onClose}
      form={form}
      isSubmitting={uploading || form.formState.isSubmitting}
      onSubmit={submit}
      title={t('title', { name: current.name.value })}
      description={t('description')}
      submitLabel={t('save')}
      cancelLabel={t('cancel')}
      error={error ?? undefined}
      sections={[
        {
          id: 'publication',
          title: t('publicationTitle'),
          fields: ['published', 'scheduleDate', 'sortOrder'],
          content: (
            <>
              <FormField
                control={form.control}
                name="published"
                render={({ field }) => (
                  <FormCheckboxCard
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    label={t('published')}
                    description={
                      noPhoto ? t('publishNeedsPhoto') : t('publishedHint')
                    }
                    disabled={noPhoto && !field.value}
                  />
                )}
              />
              {published && (
                <>
                  <FormField
                    control={form.control}
                    name="when"
                    label={t('when')}
                    render={({ field }) => (
                      <FormChoiceGroup
                        {...field}
                        options={[
                          {
                            value: 'now',
                            label: live ? t('whenLive') : t('whenNow')
                          },
                          { value: 'schedule', label: t('whenSchedule') }
                        ]}
                      />
                    )}
                  />
                  {when === 'schedule' && (
                    <FormRow>
                      <FormField
                        control={form.control}
                        name="scheduleDate"
                        label={t('scheduleDate')}
                        hint={t('scheduleHint')}
                        render={({ field }) => (
                          <FormDatePicker {...field} captionLayout="dropdown" />
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="scheduleTime"
                        label={t('scheduleTime')}
                        render={({ field }) => (
                          <FormInput {...field} type="time" icon={Clock} />
                        )}
                      />
                    </FormRow>
                  )}
                </>
              )}
              <FormField
                control={form.control}
                name="featured"
                render={({ field }) => (
                  <FormCheckboxCard
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    label={t('featured')}
                    description={t('featuredHint')}
                  />
                )}
              />
              <FormField
                control={form.control}
                name="sortOrder"
                label={t('sortOrder')}
                hint={t('sortOrderHint')}
                render={({ field }) => (
                  <FormInput
                    {...field}
                    icon={Hash}
                    inputMode="numeric"
                    maxLength={7}
                    onChange={(e) =>
                      field.onChange(e.target.value.replace(/\D/g, ''))
                    }
                  />
                )}
              />
              <FormFieldLayout label={t('slug')} hint={t('slugHint')}>
                {(ids) => (
                  <FormInput
                    {...ids}
                    value={current.slug ?? ''}
                    placeholder={t('slugPending')}
                    disabled
                    readOnly
                  />
                )}
              </FormFieldLayout>
            </>
          )
        },
        {
          id: 'gallery',
          title: t('galleryTitle'),
          content: (
            <CatalogGallery
              images={images}
              onChange={(next) =>
                form.setValue('images', next, {
                  shouldDirty: true,
                  shouldValidate: true
                })
              }
              onUpload={uploadFiles}
              uploading={uploading}
            />
          )
        }
      ]}
    />
  )
}
