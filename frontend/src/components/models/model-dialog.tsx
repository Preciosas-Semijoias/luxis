'use client'

import { useEffect, useMemo, useState } from 'react'
import imageCompression from 'browser-image-compression'
import { Tag } from 'lucide-react'
import { useForm } from 'react-hook-form'
import {
  PriceOutOfRangeWarning,
  type PriceRange
} from '@/components/models/model-prices'
import { useTranslations } from 'next-intl'
import {
  FormChoiceGroup,
  FormField,
  FormFieldLayout,
  FormInput,
  FormTextarea,
  FormShell
} from '@/components/form'
import { Thumb } from '@/components/ui/thumb'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMediaUpload } from '@/hooks/use-media-upload'
import type { UpdateModelDto } from '@/hooks/use-product-models'
import type {
  Category,
  ProductModel,
  ProductModelStatus
} from '@/lib/api-types'
import { sanitizeDecimalInput, toCurrencyString } from '@/lib/form-guidance'

type ModelDialogProps = {
  model?: ProductModel
  categories: Category[]
  isOpen: boolean
  onClose: () => void
  onSave: (id: string, dto: UpdateModelDto) => void | Promise<void>
  /** Faixa atual das peças (admin/assistente): o preço de tabela fora dela só avisa. */
  priceRange?: PriceRange | null
}

type ModelFormValues = {
  name: string
  suggestedPrice: string
  description: string
  status: ProductModelStatus
  photoUrl: string
}

const clean = (label: string) => label.replace(/\s*\*$/, '').trim()

const photoOf = (model?: ProductModel) =>
  typeof model?.photoUrl === 'string'
    ? model.photoUrl
    : model?.photoUrl?.value || ''

const valuesOf = (model?: ProductModel): ModelFormValues => ({
  name: model?.name.value || '',
  suggestedPrice: model?.suggestedPrice.value || '',
  description: model?.description?.value || '',
  status: model?.status || 'ACTIVE',
  photoUrl: photoOf(model)
})

async function compressImage(file: File): Promise<File> {
  return imageCompression(file, {
    maxWidthOrHeight: 1600,
    initialQuality: 0.8,
    useWebWorker: true
  })
}

export function ModelDialog({
  model,
  categories,
  isOpen,
  onClose,
  onSave,
  priceRange = null
}: ModelDialogProps) {
  const t = useTranslations('ModelDialog')
  const form = useForm<ModelFormValues>({ defaultValues: valuesOf(model) })
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const { upload, uploading: uploadingImage } = useMediaUpload()

  useEffect(() => {
    if (isOpen && model) {
      form.reset(valuesOf(model))
      setPhotoFile(null)
      setPhotoError(null)
    }
  }, [model, isOpen, form])

  const fileUrl = useMemo(
    () => (photoFile ? URL.createObjectURL(photoFile) : ''),
    [photoFile]
  )
  useEffect(
    () => () => (fileUrl ? URL.revokeObjectURL(fileUrl) : undefined),
    [fileUrl]
  )

  const photoUrl = form.watch('photoUrl')

  if (!model) {
    return null
  }

  const category = categories.find((c) => c.id === model.categoryId)
  const categoryName =
    typeof category?.name === 'string'
      ? category.name
      : (category?.name?.value ?? '')
  const preview = fileUrl || photoUrl || photoOf(model)
  const required = (value: string) => (value.trim() ? true : t('name'))

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      setPhotoFile(await compressImage(file))
      form.setValue('photoUrl', '')
      setPhotoError(null)
    } catch (err) {
      setPhotoError(
        `${t('compressImageError')}: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  async function submit(values: ModelFormValues) {
    if (photoFile && values.photoUrl) {
      setPhotoError(t('selectSingleImageSource'))
      return
    }
    let url = values.photoUrl
    if (photoFile) {
      try {
        url = (await upload([photoFile]))[0]
      } catch (err: any) {
        setPhotoError(`${t('uploadImageError')}: ${err.message || ''}`)
        return
      }
    }
    setPhotoError(null)
    const dto: UpdateModelDto = {
      name: values.name,
      categoryId: model!.categoryId,
      suggestedPrice: toCurrencyString(values.suggestedPrice),
      description: values.description,
      ...(url ? { photoUrl: url } : {})
    }
    await onSave(model!.id, dto)
    onClose()
  }

  const handleClose = () => {
    if (uploadingImage) {
      setPhotoError(t('uploadInProgress'))
      return
    }
    setPhotoError(null)
    onClose()
  }

  return (
    <FormShell
      variant="sheet"
      open={isOpen}
      onClose={handleClose}
      form={form}
      isSubmitting={uploadingImage || form.formState.isSubmitting}
      onSubmit={submit}
      title={t('title')}
      description={t('description')}
      submitLabel={t('saveChanges')}
      cancelLabel={t('cancel')}
      error={photoError ?? undefined}
      sections={[
        {
          id: 'data',
          title: t('name'),
          fields: ['name', 'suggestedPrice'],
          content: (
            <>
              <FormField
                control={form.control}
                name="name"
                label={t('name')}
                required
                rules={{ validate: required }}
                render={({ field }) => (
                  <FormInput {...field} icon={Tag} maxLength={80} />
                )}
              />
              <FormField
                control={form.control}
                name="suggestedPrice"
                label={clean(t('suggestedPrice'))}
                required
                rules={{ validate: (v) => (v ? true : t('suggestedPrice')) }}
                render={({ field }) => (
                  <FormInput
                    {...field}
                    prefix="R$"
                    inputMode="decimal"
                    placeholder="99,90"
                    onChange={(e) =>
                      field.onChange(sanitizeDecimalInput(e.target.value))
                    }
                  />
                )}
              />
              <PriceOutOfRangeWarning
                value={form.watch('suggestedPrice')}
                range={priceRange}
              />
              <FormFieldLayout label={t('category')}>
                {(ids) => (
                  <FormInput {...ids} value={categoryName} disabled readOnly />
                )}
              </FormFieldLayout>
              <FormField
                control={form.control}
                name="description"
                label={t('descriptionField')}
                optional
                render={({ field }) => <FormTextarea {...field} />}
              />
              <FormField
                control={form.control}
                name="status"
                label={t('status')}
                render={({ field }) => (
                  <FormChoiceGroup
                    {...field}
                    options={[
                      { value: 'ACTIVE', label: t('statuses.ACTIVE') },
                      { value: 'USED', label: t('statuses.USED') },
                      { value: 'ARCHIVED', label: t('statuses.ARCHIVED') }
                    ]}
                  />
                )}
              />
            </>
          )
        },
        {
          id: 'image',
          title: t('imageUrl'),
          content: (
            <div className="flex flex-col gap-3">
              {preview && (
                <Thumb
                  src={preview}
                  alt={t('imagePreviewAlt')}
                  className="size-28 rounded-lg border"
                />
              )}
              <Tabs defaultValue="url">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="url">URL</TabsTrigger>
                  <TabsTrigger value="upload">{t('fileTab')}</TabsTrigger>
                </TabsList>
                <TabsContent value="url">
                  <FormField
                    control={form.control}
                    name="photoUrl"
                    label={t('imageUrl')}
                    optional
                    render={({ field }) => (
                      <FormInput
                        {...field}
                        placeholder={t('imageUrlPlaceholder')}
                      />
                    )}
                  />
                </TabsContent>
                <TabsContent value="upload">
                  <FormFieldLayout label={t('imageFile')} optional>
                    {(ids) => (
                      <Input
                        {...ids}
                        type="file"
                        accept="image/*"
                        onChange={handleFile}
                      />
                    )}
                  </FormFieldLayout>
                </TabsContent>
              </Tabs>
            </div>
          )
        }
      ]}
    />
  )
}
