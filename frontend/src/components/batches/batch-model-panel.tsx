'use client'

import { useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Boxes, Gem, Shapes, Tag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { v4 as uuidv4 } from 'uuid'
import { z } from 'zod'
import {
  FormCombobox,
  FormField,
  FormFieldLayout,
  FormInput,
  FormRow,
  FormShell,
  type FormShellSection
} from '@/components/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Thumb } from '@/components/ui/thumb'
import { useCreateCategory } from '@/hooks/use-categories'
import { useMediaUpload } from '@/hooks/use-media-upload'
import {
  useCategoryCodeSuggestion,
  useModelCodeSuggestion
} from '@/hooks/use-code-suggestion'
import {
  CATEGORY_CODE,
  CodeField,
  codeProblem,
  MODEL_CODE
} from '@/components/models/code-field'
import type { Category, ProductModel } from '@/lib/api-types'
import {
  fieldHints,
  sanitizeDecimalInput,
  toCurrencyString
} from '@/lib/form-guidance'
import { modelIdentityKey } from '@/lib/model-identity'
import {
  isCategoryName,
  isModelName,
  toCategoryName,
  toModelName
} from '@/lib/name-rules'
import { queryKeys } from '@/lib/query-keys'
import {
  type BatchEntry,
  type BatchModelTarget,
  findSameModel
} from './batch-entry'

const DEFAULT_PHOTO =
  'https://dummyimage.com/500x500/cccccc/000000.png&text=Preciosas+Semijoias'
const MAX_QUANTITY = 1000

type PanelValues = {
  modelName: string
  /** `null` = automática, a sugerida pelo nome. */
  modelCode: string | null
  newCategoryCode: string | null
  categoryMode: 'existing' | 'new'
  categoryId: string
  newCategoryName: string
  photoUrl: string
  quantity: number
  unitCost: string
  salePrice: string
}

const EMPTY: PanelValues = {
  modelName: '',
  modelCode: null,
  newCategoryCode: null,
  categoryMode: 'existing',
  categoryId: '',
  newCategoryName: '',
  photoUrl: '',
  quantity: 1,
  unitCost: '',
  salePrice: ''
}

function valuesOf(target: BatchModelTarget | null): PanelValues {
  if (target?.mode === 'edit') {
    const { entry } = target
    return {
      ...EMPTY,
      modelName: entry.modelName ?? '',
      modelCode: entry.modelCode ?? null,
      categoryId: entry.categoryId ?? '',
      // A imagem provisória não é uma foto escolhida.
      photoUrl: entry.photoUrl === DEFAULT_PHOTO ? '' : (entry.photoUrl ?? ''),
      quantity: entry.quantity,
      unitCost: entry.unitCost,
      salePrice: entry.salePrice
    }
  }
  if (target?.mode === 'existing') {
    return {
      ...EMPTY,
      salePrice: toCurrencyString(target.model.suggestedPrice?.value)
    }
  }
  return { ...EMPTY, modelName: target?.name ?? '' }
}

type BatchModelPanelProps = {
  /** O que editar; `null` = fechado. */
  target: BatchModelTarget | null
  onClose: () => void
  categories: Category[]
  models: ProductModel[]
  /** Itens já no lote, para recusar modelo repetido. */
  entries: BatchEntry[]
  /** `index` só na edição. */
  onSave: (entry: BatchEntry, index?: number) => void
}

/**
 * Painel único do modelo no lote: dados do modelo novo (com a categoria nova
 * embutida) e a quantidade e os preços. A categoria só é gravada no envio; o
 * modelo novo é criado pelo servidor junto com o lote.
 */
export function BatchModelPanel({
  target,
  onClose,
  categories,
  models,
  entries,
  onSave
}: BatchModelPanelProps) {
  const t = useTranslations('BatchModelPanel')
  const queryClient = useQueryClient()
  const { mutateAsync: createCategory } = useCreateCategory(queryClient)
  const { upload, uploading } = useMediaUpload()

  // Mantém o conteúdo enquanto o painel anima ao fechar.
  const [shown, setShown] = useState(target)
  if (target && target !== shown) setShown(target)
  // "Usar o existente": troca o modelo novo por um já cadastrado.
  const [chosenModel, setChosenModel] = useState<ProductModel | null>(null)
  const [createdCategories, setCreatedCategories] = useState<Category[]>([])
  const [error, setError] = useState<string | null>(null)
  // Remonta o campo de arquivo, que não é controlado.
  const [fileKey, setFileKey] = useState(0)

  const targetModel = shown && 'model' in shown ? shown.model : undefined
  const model = chosenModel ?? targetModel
  const isNewModel = !model
  const isEdit = shown?.mode === 'edit'

  const schema = useMemo(
    () =>
      z
        .object({
          modelName: z.string(),
          modelCode: z.string().nullable(),
          newCategoryCode: z.string().nullable(),
          categoryMode: z.enum(['existing', 'new']),
          categoryId: z.string(),
          newCategoryName: z.string(),
          photoUrl: z.string(),
          quantity: z
            .number({ error: t('validation.quantity') })
            .int(t('validation.quantity'))
            .min(1, t('validation.quantity'))
            .max(MAX_QUANTITY, t('validation.quantity')),
          unitCost: z
            .string()
            .refine((v) => toCurrencyString(v), t('validation.unitCost')),
          salePrice: z
            .string()
            .refine((v) => toCurrencyString(v), t('validation.salePrice'))
        })
        // `when`: mostra estes erros junto com os dos campos acima.
        .refine((v) => !isNewModel || isModelName(toModelName(v.modelName)), {
          path: ['modelName'],
          message: t('validation.modelName'),
          when: () => true
        })
        .refine(
          (v) => !isNewModel || v.categoryMode === 'new' || v.categoryId,
          {
            path: ['categoryId'],
            message: t('validation.category'),
            when: () => true
          }
        )
        .refine(
          (v) =>
            !isNewModel ||
            v.categoryMode === 'existing' ||
            isCategoryName(toCategoryName(v.newCategoryName)),
          {
            path: ['newCategoryName'],
            message: t('validation.newCategory'),
            when: () => true
          }
        ),
    [isNewModel, t]
  )

  const form = useForm<PanelValues>({
    resolver: zodResolver(schema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: valuesOf(target)
  })
  const { reset } = form

  const restart = (values: PanelValues) => {
    reset(values)
    setChosenModel(null)
    setError(null)
    setFileKey((key) => key + 1)
  }

  // Cada abertura começa dos valores do item, ou do zero.
  useEffect(() => {
    if (target) restart(valuesOf(target))
  }, [target])

  const allCategories = [
    ...categories,
    ...createdCategories.filter((c) => !categories.some((o) => o.id === c.id))
  ]
  const findCategory = (name: string) =>
    allCategories.find(
      (c) => modelIdentityKey(c.name.value) === modelIdentityKey(name)
    )

  const [modelName, categoryMode, categoryId, newCategoryName, photoUrl] =
    form.watch([
      'modelName',
      'categoryMode',
      'categoryId',
      'newCategoryName',
      'photoUrl'
    ])
  const resolvedCategoryId =
    categoryMode === 'new' ? findCategory(newCategoryName)?.id : categoryId
  const registered =
    isNewModel && modelName.trim() && resolvedCategoryId
      ? models.find(
          (m) =>
            m.categoryId === resolvedCategoryId &&
            modelIdentityKey(m.name.value) === modelIdentityKey(modelName)
        )
      : undefined

  const [modelCode, newCategoryCode] = form.watch([
    'modelCode',
    'newCategoryCode'
  ])
  const newCategory = categoryMode === 'new' && !resolvedCategoryId
  const categorySuggestion = useCategoryCodeSuggestion(
    newCategory ? newCategoryName : ''
  )
  const categoryCode = newCategory
    ? newCategoryCode || categorySuggestion
    : allCategories.find((c) => c.id === resolvedCategoryId)?.code
  const categoryOwners = allCategories.map((c) => ({
    id: c.id,
    name: c.name.value,
    code: c.code
  }))
  // Modelos da categoria: os cadastrados e os novos que já estão neste lote.
  const editedIndex = shown?.mode === 'edit' ? shown.index : undefined
  const batchCodes = entries.filter(
    (e, index) =>
      index !== editedIndex &&
      !!e.modelCode &&
      !!resolvedCategoryId &&
      e.categoryId === resolvedCategoryId
  )
  const modelOwners = [
    ...models
      .filter(
        (m) => !!resolvedCategoryId && m.categoryId === resolvedCategoryId
      )
      .map((m) => ({ id: m.id, name: m.name.value, code: m.code })),
    ...batchCodes.map((e) => ({ name: e.modelName ?? '', code: e.modelCode }))
  ]
  const modelSuggestion = useModelCodeSuggestion({
    name: isNewModel ? modelName : '',
    ...(resolvedCategoryId ? { categoryId: resolvedCategoryId } : {}),
    ...(newCategory && newCategoryName
      ? { categoryName: newCategoryName.trim() }
      : {}),
    ...(batchCodes.length
      ? { taken: batchCodes.map((e) => e.modelCode).join(',') }
      : {})
  })

  const focusField = (name: 'modelName' | 'newCategoryName') =>
    // Depois de o campo aparecer e de a lista devolver o foco.
    window.setTimeout(() => form.setFocus(name), 50)

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError(null)
    try {
      form.setValue('photoUrl', (await upload([file]))[0])
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : t('uploadImageError')
      )
    }
  }

  /** Categoria do modelo novo; grava a nova só aqui, uma única vez. */
  async function resolveCategoryId(values: PanelValues): Promise<string> {
    if (values.categoryMode === 'existing') return values.categoryId
    const name = toCategoryName(values.newCategoryName)
    let category = findCategory(name)
    if (!category) {
      const code = values.newCategoryCode || categorySuggestion
      const response = await createCategory({
        name,
        ...(code ? { code } : {})
      }).catch(async (cause) => {
        // Pode ter gravado e só a resposta se perdido: com a lista atualizada,
        // o próximo envio encontra a categoria em vez de gravar outra.
        await queryClient.invalidateQueries({
          queryKey: queryKeys.categories.all()
        })
        throw cause
      })
      category = (response as unknown as { data: Category }).data
      const created = category
      setCreatedCategories((prev) => [...prev, created])
    }
    // Se algo falhar depois daqui, o próximo envio já usa a gravada.
    form.setValue('categoryId', category.id)
    form.setValue('categoryMode', 'existing')
    return category.id
  }

  /** Devolve `true` se o item entrou no lote. */
  async function save(values: PanelValues): Promise<boolean> {
    setError(null)
    const index = shown?.mode === 'edit' ? shown.index : undefined
    const previous = shown?.mode === 'edit' ? shown.entry : undefined
    const chosenCode = values.modelCode || modelSuggestion
    // Os campos de sigla já mostram o motivo; modelo cadastrado não tem campo.
    // Com o nome igual ao de um cadastrado, o servidor usa o existente.
    if (
      !model &&
      !registered &&
      (codeProblem(chosenCode, MODEL_CODE, modelOwners) ||
        (newCategory &&
          codeProblem(
            values.newCategoryCode || categorySuggestion,
            CATEGORY_CODE,
            categoryOwners
          )))
    ) {
      return false
    }
    const base = {
      quantity: values.quantity,
      unitCost: toCurrencyString(values.unitCost),
      salePrice: toCurrencyString(values.salePrice)
    }
    const entry: BatchEntry = model
      ? {
          ...base,
          modelId: model.id,
          modelName: model.name.value,
          categoryId: model.categoryId,
          photoUrl: model.photoUrl?.value || ''
        }
      : {
          ...base,
          modelId: previous?.modelId ?? uuidv4(),
          modelName: toModelName(values.modelName),
          ...(chosenCode ? { modelCode: chosenCode } : {}),
          categoryId: resolvedCategoryId,
          photoUrl: values.photoUrl || DEFAULT_PHOTO
        }
    if (findSameModel(entries, entry, index) >= 0) {
      setError(t('duplicated', { name: entry.modelName ?? '' }))
      return false
    }
    try {
      if (!model) entry.categoryId = await resolveCategoryId(values)
      onSave(entry, index)
      return true
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : ''
      setError([t('saveError'), detail].filter(Boolean).join(' '))
      return false
    }
  }

  const modelSection: FormShellSection<PanelValues> = {
    id: 'model',
    title: t('modelSection'),
    icon: Gem,
    hidden: !isNewModel,
    fields: ['modelName', 'categoryId', 'newCategoryName'],
    content: (
      <>
        <FormField
          control={form.control}
          name="modelName"
          label={t('modelName')}
          hint={t('modelNameHint')}
          required
          render={({ field }) => (
            <FormInput {...field} icon={Tag} maxLength={80} />
          )}
        />
        {registered && (
          <p
            role="status"
            className="text-warning-foreground -mt-2 flex flex-wrap items-center gap-2 text-xs"
          >
            {t('existingModel')}
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={() => {
                setChosenModel(registered)
                setError(null)
              }}
            >
              {t('useExisting')}
            </button>
          </p>
        )}
        {categoryMode === 'existing' ? (
          <FormField
            key="category"
            control={form.control}
            name="categoryId"
            label={t('category')}
            required
            render={({ field }) => (
              <FormCombobox
                {...field}
                icon={Shapes}
                options={allCategories.map((c) => ({
                  value: c.id,
                  label: c.name.value
                }))}
                placeholder={t('selectCategory')}
                searchPlaceholder={t('searchCategory')}
                emptyText={t('noCategoriesFound')}
                createAction={{
                  label: t('createCategory'),
                  onSelect: (search) => {
                    form.setValue('newCategoryName', toCategoryName(search))
                    form.setValue('categoryMode', 'new')
                    form.clearErrors('categoryId')
                    focusField('newCategoryName')
                  }
                }}
              />
            )}
          />
        ) : (
          <div className="bg-muted/30 flex flex-col gap-2 rounded-xl border p-3">
            <FormField
              key="new-category"
              control={form.control}
              name="newCategoryName"
              label={t('newCategoryName')}
              hint={t('newCategoryHint')}
              required
              render={({ field }) => (
                <FormInput {...field} icon={Shapes} maxLength={80} />
              )}
            />
            {newCategory && newCategoryName.trim() && (
              <CodeField
                value={newCategoryCode}
                onChange={(next) => form.setValue('newCategoryCode', next)}
                suggestion={categorySuggestion}
                size={CATEGORY_CODE}
                owners={categoryOwners}
                label={t('categoryCode')}
                example={(code) =>
                  `${code}-${modelCode || modelSuggestion || '···'}-001`
                }
              />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-primary -ml-2 self-start"
              onClick={() => {
                form.setValue('categoryMode', 'existing')
                form.setValue('newCategoryName', '')
                form.setValue('newCategoryCode', null)
                form.clearErrors('newCategoryName')
              }}
            >
              {t('chooseExistingCategory')}
            </Button>
          </div>
        )}
        {!registered && modelName.trim() && (
          <CodeField
            value={modelCode}
            onChange={(next) => form.setValue('modelCode', next)}
            suggestion={modelSuggestion}
            size={MODEL_CODE}
            owners={modelOwners}
            label={t('modelCode')}
            example={(code) => `${categoryCode || '···'}-${code}-001`}
          />
        )}
        <FormFieldLayout label={t('photo')} optional>
          {(ids) => (
            <>
              <Input
                {...ids}
                key={fileKey}
                type="file"
                accept="image/*"
                onChange={handleUpload}
                disabled={uploading}
              />
              {photoUrl && (
                // O div evita que o campo estique a miniatura.
                <div className="mt-2">
                  <Thumb
                    src={photoUrl}
                    alt={t('photoAlt')}
                    className="size-16 rounded"
                  />
                </div>
              )}
            </>
          )}
        </FormFieldLayout>
      </>
    )
  }

  const priceField = (name: 'unitCost' | 'salePrice') => (
    <FormField
      control={form.control}
      name={name}
      label={t(name)}
      hint={fieldHints.currency}
      required
      render={({ field }) => (
        <FormInput
          {...field}
          prefix="R$"
          inputMode="decimal"
          placeholder="0,00"
          maxLength={10}
          onChange={(e) => field.onChange(sanitizeDecimalInput(e.target.value))}
        />
      )}
    />
  )

  const batchSection: FormShellSection<PanelValues> = {
    id: 'batch',
    title: t('batchSection'),
    icon: Boxes,
    fields: ['quantity', 'unitCost', 'salePrice'],
    content: (
      <>
        <FormField
          control={form.control}
          name="quantity"
          label={t('quantity')}
          required
          render={({ field }) => (
            <FormInput
              type="number"
              min={1}
              max={MAX_QUANTITY}
              step={1}
              inputMode="numeric"
              suffix={t('unit')}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={Number.isNaN(field.value) ? '' : field.value}
              onChange={(e) => field.onChange(e.target.valueAsNumber)}
            />
          )}
        />
        <FormRow>
          {priceField('unitCost')}
          {priceField('salePrice')}
        </FormRow>
      </>
    )
  }

  const title = isEdit
    ? t('editTitle')
    : isNewModel
      ? t('newTitle')
      : t('addTitle')

  return (
    <FormShell
      variant="sheet"
      wizard="never"
      open={target !== null}
      onClose={onClose}
      form={form}
      isSubmitting={uploading || form.formState.isSubmitting}
      onSubmit={async (values) => {
        if (await save(values)) onClose()
      }}
      secondaryAction={
        !isEdit && isNewModel
          ? {
              label: t('addAnother'),
              onSubmit: async (values) => {
                if (!(await save(values))) return
                restart(EMPTY)
                focusField('modelName')
              }
            }
          : undefined
      }
      title={title}
      description={model?.name.value}
      submitLabel={isEdit ? t('save') : t('add')}
      error={error ?? undefined}
      sections={[modelSection, batchSection]}
    />
  )
}
