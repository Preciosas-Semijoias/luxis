'use client'

import { useState } from 'react'
import { Shapes, Tag } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { v4 as uuidv4 } from 'uuid'
import {
  FormCombobox,
  FormField,
  FormFieldLayout,
  FormInput,
  FormShell
} from '@/components/form'
import { Thumb } from '@/components/ui/thumb'
import { Input } from '@/components/ui/input'
import { NewCategoryDialog } from '@/components/categories/new-category-dialog'
import { useMediaUpload } from '@/hooks/use-media-upload'
import {
  type CreateCategoryDto,
  type GetAllCategoriesResponse,
  useCreateCategory
} from '@/hooks/use-categories'
import type { Category, ProductModel } from '@/lib/api-types'
import { modelIdentityKey } from '@/lib/model-identity'
import {
  fieldHints,
  sanitizeDecimalInput,
  toCurrencyString
} from '@/lib/form-guidance'

export type NewModelDialogProps = {
  open: boolean
  onClose: () => void
  categories: GetAllCategoriesResponse
  onAdd: (entry: any) => void
  /** Modelos já cadastrados: avisa quando o nome já existe na categoria. */
  existingModels?: ProductModel[]
}

type NewModelValues = {
  modelName: string
  categoryId: string
  suggestedPrice: string
}

const EMPTY: NewModelValues = {
  modelName: '',
  categoryId: '',
  suggestedPrice: ''
}

const clean = (label: string) => label.replace(/\s*\*$/, '').trim()

export function NewModelDialog({
  open,
  onClose,
  categories,
  onAdd,
  existingModels
}: NewModelDialogProps) {
  const t = useTranslations('NewModelDialog')
  const queryClient = useQueryClient()
  const form = useForm<NewModelValues>({ defaultValues: EMPTY })
  const watchedName = form.watch('modelName')
  const watchedCategory = form.watch('categoryId')
  const existing = watchedName?.trim()
    ? existingModels?.find(
        (m) =>
          m.categoryId === watchedCategory &&
          modelIdentityKey(m.name.value) === modelIdentityKey(watchedName)
      )
    : undefined
  const [photoUrl, setPhotoUrl] = useState('')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [showNewCategoryDialog, setShowNewCategoryDialog] = useState(false)
  const [extraCategories, setExtraCategories] = useState<Category[]>([])
  const { upload, uploading: uploadingImage } = useMediaUpload()
  const { mutateAsync: createCategory } = useCreateCategory(queryClient)

  const options = [...(categories ?? []), ...extraCategories]
    .filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i)
    .map((c) => ({ value: c.id, label: c.name.value }))
  const required = (value: string) => (value ? true : t('requiredFieldsError'))

  async function handleCreateCategory(data: CreateCategoryDto) {
    const response = await createCategory(data)
    const created = (response as any)?.data as Category
    return { ...created, status: created?.status || 'ACTIVE' } as Category
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadError(null)
    try {
      setPhotoUrl((await upload([file]))[0])
    } catch {
      setUploadError(t('uploadImageError'))
    }
  }

  const reset = () => {
    form.reset(EMPTY)
    setPhotoUrl('')
    setUploadError(null)
  }

  return (
    <>
      <FormShell
        variant="dialog"
        open={open}
        onClose={() => {
          reset()
          onClose()
        }}
        form={form}
        isSubmitting={uploadingImage}
        onSubmit={(values) => {
          onAdd({
            modelId: uuidv4(),
            modelName: values.modelName.trim(),
            categoryId: values.categoryId,
            quantity: 1,
            unitCost: toCurrencyString(values.suggestedPrice),
            salePrice: toCurrencyString(values.suggestedPrice),
            photoUrl:
              photoUrl !== ''
                ? photoUrl
                : 'https://dummyimage.com/500x500/cccccc/000000.png&text=Preciosas+Semijoias'
          })
          reset()
          onClose()
        }}
        title={t('title')}
        submitLabel={t('add')}
        cancelLabel={t('cancel')}
        error={uploadError ?? undefined}
        sections={[
          {
            id: 'model',
            title: t('title'),
            fields: ['modelName', 'categoryId', 'suggestedPrice'],
            content: (
              <>
                <FormField
                  control={form.control}
                  name="modelName"
                  label={clean(t('modelName'))}
                  required
                  rules={{ validate: (v) => required(v.trim()) }}
                  render={({ field }) => (
                    <FormInput {...field} icon={Tag} maxLength={80} />
                  )}
                />
                {existing && (
                  <p
                    role="status"
                    className="text-warning-foreground -mt-2 flex flex-wrap items-center gap-2 text-xs"
                  >
                    {t('existingModel')}
                    <button
                      type="button"
                      className="underline underline-offset-2"
                      onClick={() => {
                        const price = toCurrencyString(
                          form.getValues('suggestedPrice')
                        )
                        onAdd({
                          modelId: existing.id,
                          modelName: existing.name.value,
                          categoryId: existing.categoryId,
                          quantity: 1,
                          unitCost: price,
                          salePrice: price
                        })
                        reset()
                        onClose()
                      }}
                    >
                      {t('useExisting')}
                    </button>
                  </p>
                )}
                <FormField
                  control={form.control}
                  name="categoryId"
                  label={clean(t('category'))}
                  required
                  rules={{ validate: required }}
                  render={({ field }) => (
                    <FormCombobox
                      {...field}
                      icon={Shapes}
                      options={options}
                      placeholder={t('selectCategory')}
                      searchPlaceholder={t('searchCategory')}
                      emptyText={t('noCategoriesFound')}
                      createAction={{
                        label: t('createNewCategory'),
                        onSelect: () => setShowNewCategoryDialog(true)
                      }}
                    />
                  )}
                />
                <FormField
                  control={form.control}
                  name="suggestedPrice"
                  label={clean(t('suggestedPrice'))}
                  hint={fieldHints.currency}
                  required
                  rules={{ validate: required }}
                  render={({ field }) => (
                    <FormInput
                      {...field}
                      prefix="R$"
                      inputMode="decimal"
                      placeholder="149,90"
                      maxLength={10}
                      onChange={(e) =>
                        field.onChange(sanitizeDecimalInput(e.target.value))
                      }
                    />
                  )}
                />
                <FormFieldLayout label={t('optionalImage')} optional>
                  {(ids) => (
                    <>
                      <Input
                        {...ids}
                        type="file"
                        accept="image/*"
                        onChange={handleUpload}
                        disabled={uploadingImage}
                      />
                      {photoUrl && (
                        <Thumb
                          src={photoUrl}
                          alt={t('imagePreviewAlt')}
                          className="mt-2 size-16 rounded"
                        />
                      )}
                    </>
                  )}
                </FormFieldLayout>
              </>
            )
          }
        ]}
      />
      <NewCategoryDialog
        open={showNewCategoryDialog}
        onClose={() => setShowNewCategoryDialog(false)}
        onAdd={(category) => {
          setExtraCategories((prev) => [...prev, category])
          form.setValue('categoryId', category.id, { shouldValidate: true })
          setShowNewCategoryDialog(false)
        }}
        onCreateCategory={async (name: string) =>
          handleCreateCategory({ name })
        }
      />
    </>
  )
}
