'use client'

import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Boxes, Gem, PencilLine, Plus, Trash2, Truck } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { SupplierCreateDialog } from '@/components/suppliers/supplier-create-dialog'
import { NewModelDialog } from '@/components/models/new-model-dialog'
import { Thumb } from '@/components/ui/thumb'
import { Button } from '@/components/ui/button'
import { useCreateSupplier, useGetSuppliers } from '@/hooks/use-suppliers'
import { useGetModels } from '@/hooks/use-product-models'
import { useGetCategories } from '@/hooks/use-categories'
import { CreateBatchDto, useCreateBatch } from '@/hooks/use-batches'
import { ProductModel } from '@/lib/api-types'
import { useRouter } from '@/lib/i18n/navigation'
import { useFormatters } from '@/lib/use-formatters'
import {
  FormCombobox,
  FormDatePicker,
  FormField,
  FormRow,
  FormShell,
  type FormShellSection,
  FormSummary,
  readValue
} from '@/components/form'
import { ModelAddFields } from './model-add-fields-dialog'

export function BatchCreateForm() {
  const t = useTranslations('BatchCreateForm')
  const { currency, date, number } = useFormatters()
  const batchSchema = z.object({
    supplier: z.string().min(1, t('validation.supplier')),
    arrivalDate: z.string().min(1, t('validation.arrivalDate')),
    entries: z
      .array(
        z.object({
          modelId: z.optional(z.string()),
          modelName: z.optional(z.string()),
          categoryId: z.optional(z.string()),
          quantity: z.number().min(1, t('validation.quantity')),
          unitCost: z.string().min(1, t('validation.unitCost')),
          salePrice: z.string().min(1, t('validation.salePrice')),
          photoUrl: z.optional(z.string())
        })
      )
      // Mesmo limite do backend (ArrayNotEmpty): lote sem modelo é recusado.
      .min(1, t('validation.entries'))
  })

  type BatchFormValues = z.infer<typeof batchSchema>
  type BatchEntry = BatchFormValues['entries'][number]

  const form = useForm<BatchFormValues>({
    resolver: zodResolver(batchSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      supplier: '',
      arrivalDate: '',
      entries: []
    }
  })

  const [supplier, arrivalDate, watchedEntries] = useWatch({
    control: form.control,
    name: ['supplier', 'arrivalDate', 'entries']
  })
  const entries = watchedEntries ?? []

  const queryClient = useQueryClient()
  const { data: suppliers, isLoading: isLoadingSuppliers } = useGetSuppliers()
  const [showNewSupplierDialog, setShowNewSupplierDialog] = useState(false)
  const { mutateAsync: createSupplier } = useCreateSupplier(queryClient)
  const { mutateAsync: createBatch } = useCreateBatch(queryClient)

  // MODELS
  const { data: models, isLoading: isLoadingModels } = useGetModels()
  const { data: categories } = useGetCategories()
  const [selectedModel, setSelectedModel] = useState<ProductModel | null>(null)
  // Estado para controlar edição de entry
  const [editingEntryIdx, setEditingEntryIdx] = useState<number | undefined>(
    undefined
  )
  const [showModelAddDialog, setShowModelAddDialog] = useState(false)
  const [showNewModelDialog, setShowNewModelDialog] = useState(false)

  const router = useRouter()
  const editingEntry =
    typeof editingEntryIdx === 'number' ? entries[editingEntryIdx] : undefined

  async function onSubmit(data: BatchFormValues) {
    const dto: CreateBatchDto = {
      supplierId: data.supplier,
      arrivalDate: new Date(data.arrivalDate).toISOString(),
      entries: data.entries.map((e) => ({
        modelId: e.modelId,
        modelName: e.modelName,
        categoryId: e.categoryId,
        quantity: e.quantity,
        unitCost: e.unitCost,
        salePrice: e.salePrice,
        photoUrl: e.photoUrl
      }))
    }
    try {
      // Só navega depois do sucesso; em erro o formulário continua preenchido
      // (o toast de erro já é exibido pelo hook).
      await createBatch(dto)
      router.push('/home/batches')
    } catch {
      // mantém a tela e os dados para a pessoa corrigir e tentar de novo
    }
  }

  function handleCreateSupplier(dto: { name: string; phone: string }) {
    createSupplier(dto)
  }

  function setEntries(next: BatchEntry[]) {
    form.setValue('entries', next, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted
    })
  }

  function handleAddModel(
    model: ProductModel,
    quantity: number,
    unitCost: string,
    salePrice: string
  ) {
    const exists = form.getValues('entries').some((e) => e.modelId === model.id)
    if (!exists) {
      setEntries([
        ...form.getValues('entries'),
        {
          modelId: model.id,
          modelName: model.name.value,
          categoryId: model.categoryId,
          quantity: quantity,
          unitCost: unitCost,
          salePrice: salePrice,
          photoUrl: model.photoUrl?.value || ''
        }
      ])
    }
  }

  function startEdit(idx: number) {
    const entry = entries[idx]
    const foundModel = models?.find((m) => m.id === entry.modelId)
    setSelectedModel(
      foundModel ??
        ({
          id: entry.modelId,
          name: { value: entry.modelName },
          categoryId: entry.categoryId,
          photoUrl: { value: entry.photoUrl }
        } as ProductModel)
    )
    setEditingEntryIdx(idx)
    setShowModelAddDialog(true)
  }

  function removeEntry(idx: number) {
    const next = [...form.getValues('entries')]
    next.splice(idx, 1)
    setEntries(next)
  }

  const supplierOptions = useMemo(
    () =>
      (suppliers ?? []).map((s) => ({
        value: s.id,
        label: readValue(s.name) || s.id
      })),
    [suppliers]
  )
  const usedModelIds = new Set(entries.map((e) => e.modelId))
  const modelOptions = useMemo(
    () =>
      (models ?? []).map((m) => ({
        value: m.id,
        label: m.name.value,
        description: categories?.find((c) => c.id === m.categoryId)?.name.value
      })),
    [models, categories]
  )
  const supplierName = supplierOptions.find((s) => s.value === supplier)?.label

  const totals = entries.reduce(
    (acc, e) => ({
      units: acc.units + (e.quantity || 0),
      cost: acc.cost + (Number(e.unitCost) || 0) * (e.quantity || 0),
      sale: acc.sale + (Number(e.salePrice) || 0) * (e.quantity || 0)
    }),
    { units: 0, cost: 0, sale: 0 }
  )

  const entriesList = entries.length > 0 && (
    <div className="bg-card overflow-hidden rounded-xl border">
      <ul className="divide-y">
        {entries.map((entry, idx) => {
          const model = models?.find((m) => m.id === entry.modelId)
          const category = categories?.find((c) => c.id === entry.categoryId)
          const photo = entry.photoUrl || model?.photoUrl?.value
          const name = entry.modelName || model?.name.value || ''
          return (
            <li
              key={`${entry.modelId}-${idx}`}
              className="flex items-center gap-3 px-3 py-3"
            >
              {photo ? (
                <Thumb
                  src={photo}
                  alt={name}
                  className="ring-border size-11 shrink-0 rounded-md ring-1"
                />
              ) : (
                <span className="bg-muted text-muted-foreground flex size-11 shrink-0 items-center justify-center rounded-md">
                  <Gem className="size-4" aria-hidden />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{name}</p>
                <p className="text-muted-foreground truncate text-xs">
                  {[
                    category?.name.value,
                    t('entryLine', {
                      quantity: entry.quantity,
                      cost: currency(entry.unitCost),
                      price: currency(entry.salePrice)
                    })
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => startEdit(idx)}
                  aria-label={t('editEntry', { name })}
                >
                  <PencilLine />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="hover:text-destructive"
                  onClick={() => removeEntry(idx)}
                  aria-label={t('removeEntry', { name })}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="bg-muted/40 grid grid-cols-3 gap-2 border-t px-3 py-2.5 text-xs">
        <span>
          <span className="text-muted-foreground block">{t('totalUnits')}</span>
          <span className="tabular text-sm font-semibold">
            {number(totals.units)}
          </span>
        </span>
        <span>
          <span className="text-muted-foreground block">{t('totalCost')}</span>
          <span className="tabular text-sm font-semibold">
            {currency(totals.cost)}
          </span>
        </span>
        <span>
          <span className="text-muted-foreground block">{t('totalSale')}</span>
          <span className="tabular text-sm font-semibold">
            {currency(totals.sale)}
          </span>
        </span>
      </div>
    </div>
  )

  const sections: FormShellSection<BatchFormValues>[] = [
    {
      id: 'arrival',
      title: t('sections.arrival'),
      stepLabel: t('sections.arrivalShort'),
      description: t('sections.arrivalHint'),
      icon: Truck,
      fields: ['supplier', 'arrivalDate'],
      content: (
        <FormRow>
          <FormField
            control={form.control}
            name="supplier"
            label={t('supplier')}
            required
            render={({ field }) => (
              <FormCombobox
                {...field}
                icon={Truck}
                options={supplierOptions}
                loading={isLoadingSuppliers}
                placeholder={t('selectSupplier')}
                searchPlaceholder={t('searchSupplier')}
                emptyText={t('noSupplierFound')}
                createAction={{
                  label: t('createSupplier'),
                  onSelect: () => setShowNewSupplierDialog(true)
                }}
              />
            )}
          />
          <FormField
            control={form.control}
            name="arrivalDate"
            label={t('arrivalDate')}
            required
            render={({ field }) => (
              <FormDatePicker
                {...field}
                captionLayout="dropdown"
                placeholder={t('selectDate')}
              />
            )}
          />
        </FormRow>
      ),
      summary: (
        <FormSummary
          items={[
            { label: t('supplier'), value: supplierName },
            {
              label: t('arrivalDate'),
              value: arrivalDate ? date(arrivalDate) : undefined
            }
          ]}
        />
      )
    },
    {
      id: 'models',
      title: t('sections.models'),
      stepLabel: t('sections.modelsShort'),
      description: t('sections.modelsHint'),
      icon: Boxes,
      fields: ['entries'],
      content: (
        <>
          <FormField
            control={form.control}
            name="entries"
            label={t('addModel')}
            required
            render={({ field }) => (
              <FormCombobox
                value=""
                name={field.name}
                ref={field.ref}
                onBlur={field.onBlur}
                onChange={(id) => {
                  const model = models?.find((m) => m.id === id)
                  if (!model) return
                  const idx = entries.findIndex((e) => e.modelId === id)
                  if (idx >= 0) {
                    startEdit(idx)
                    return
                  }
                  setEditingEntryIdx(undefined)
                  setSelectedModel(model)
                  setShowModelAddDialog(true)
                }}
                icon={Plus}
                options={modelOptions.map((o) => ({
                  ...o,
                  description: usedModelIds.has(o.value)
                    ? t('alreadyAdded')
                    : o.description
                }))}
                loading={isLoadingModels}
                placeholder={t('selectModel')}
                searchPlaceholder={t('searchModel')}
                emptyText={t('noModelFound')}
                createAction={{
                  label: t('createModel'),
                  onSelect: () => setShowNewModelDialog(true)
                }}
              />
            )}
          />
          {entriesList || (
            <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-6 text-center text-sm">
              {t('noEntries')}
            </p>
          )}
        </>
      ),
      summary: entriesList ? (
        <FormSummary
          items={[
            { label: t('modelsCount'), value: number(entries.length) },
            { label: t('totalUnits'), value: number(totals.units) },
            { label: t('totalCost'), value: currency(totals.cost) },
            { label: t('totalSale'), value: currency(totals.sale) }
          ]}
        />
      ) : undefined
    }
  ]

  return (
    <>
      <FormShell
        variant="page"
        form={form}
        onSubmit={onSubmit}
        sections={sections}
        title={t('title')}
        description={t('description')}
        submitLabel={t('submit')}
        onClose={() => router.push('/home/batches')}
        footerSummary={
          entries.length > 0
            ? t('footerSummary', {
                models: entries.length,
                units: totals.units
              })
            : undefined
        }
      />
      {/* Diálogos fora do <form> principal */}
      {selectedModel && (
        <ModelAddFields
          open={showModelAddDialog}
          modelName={selectedModel.name.value}
          initial={
            typeof editingEntryIdx === 'number' && editingEntry
              ? {
                  quantity: editingEntry.quantity,
                  unitCost: editingEntry.unitCost,
                  salePrice: editingEntry.salePrice
                }
              : undefined
          }
          isEdit={typeof editingEntryIdx === 'number'}
          onAdd={({ quantity, unitCost, salePrice }) => {
            if (typeof editingEntryIdx === 'number') {
              // Edita o item existente
              const newEntries = [...form.getValues('entries')]
              newEntries[editingEntryIdx] = {
                ...newEntries[editingEntryIdx],
                quantity,
                unitCost,
                salePrice
              }
              setEntries(newEntries)
              setEditingEntryIdx(undefined)
            } else {
              handleAddModel(selectedModel, quantity, unitCost, salePrice)
            }
            setShowModelAddDialog(false)
            setSelectedModel(null)
          }}
          onCancel={() => {
            setShowModelAddDialog(false)
            setSelectedModel(null)
            setEditingEntryIdx(undefined)
          }}
        />
      )}
      <SupplierCreateDialog
        isOpen={showNewSupplierDialog}
        onClose={() => setShowNewSupplierDialog(false)}
        onCreate={handleCreateSupplier}
      />
      {categories && (
        <NewModelDialog
          open={showNewModelDialog}
          onClose={() => setShowNewModelDialog(false)}
          categories={categories}
          existingModels={models}
          onAdd={(entry) => {
            setEntries([...form.getValues('entries'), entry])
            setShowNewModelDialog(false)
          }}
        />
      )}
    </>
  )
}
