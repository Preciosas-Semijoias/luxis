'use client'

import { useMemo, useState } from 'react'
import { useFieldArray, useForm, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Tag, Target, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { z } from 'zod'
import type { PromotionDraftDto, PromotionDto } from '@/api/model'
import {
  type ComboboxOption,
  FormChoiceGroup,
  FormCombobox,
  FormField,
  FormDateTimePicker,
  FormInput,
  FormRow,
  FormShell,
  FormSummary
} from '@/components/form'
import {
  applyCampaignWindow,
  CampaignSelect
} from '@/components/campaigns/campaign-select'
import { Button } from '@/components/ui/button'
import { useGetCategories } from '@/hooks/use-categories'
import { promotionErrorMessage } from '@/hooks/use-promotions'
import { useGetModels } from '@/hooks/use-product-models'
import {
  draftToValues,
  editLocks,
  emptyPromotionValues,
  emptyTarget,
  finalPrice,
  type PromotionFormValues,
  type PromotionKind,
  promotionToValues,
  type TargetScope,
  toHundredths
} from '@/lib/promotions'
import { useFormatters } from '@/lib/use-formatters'

const SCOPES: TargetScope[] = ['MODEL', 'CATEGORY', 'ALL']
const KINDS: PromotionKind[] = ['FIXED_PRICE', 'PERCENT_OFF']

type Translate = ReturnType<typeof useTranslations<'Promotions.form'>>

function buildSchema(t: Translate, original: PromotionDto | null | undefined) {
  const target = z.object({
    id: z.string().optional(),
    scope: z.enum(['MODEL', 'CATEGORY', 'ALL']),
    productModelId: z.string(),
    categoryId: z.string(),
    value: z.string(),
    unitLimit: z.string()
  })
  return z
    .object({
      name: z.string().trim().min(1, t('errors.name')).max(120),
      campaignId: z.string(),
      kind: z.enum(['FIXED_PRICE', 'PERCENT_OFF']),
      startsAt: z.string().min(1, t('errors.startsAt')),
      endsAt: z.string().min(1, t('errors.endsAt')),
      targets: z.array(target).min(1, t('errors.targets'))
    })
    .superRefine((values, ctx) => {
      if (
        values.startsAt &&
        values.endsAt &&
        new Date(values.endsAt).getTime() <= new Date(values.startsAt).getTime()
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['endsAt'],
          message: t('errors.endsBeforeStart')
        })
      }
      values.targets.forEach((entry, index) => {
        const at = (field: string) => ['targets', index, field]
        if (entry.scope === 'MODEL' && !entry.productModelId) {
          ctx.addIssue({
            code: 'custom',
            path: at('productModelId'),
            message: t('errors.model')
          })
        }
        if (entry.scope === 'CATEGORY' && !entry.categoryId) {
          ctx.addIssue({
            code: 'custom',
            path: at('categoryId'),
            message: t('errors.category')
          })
        }
        if (values.kind === 'FIXED_PRICE' && entry.scope !== 'MODEL') {
          ctx.addIssue({
            code: 'custom',
            path: at('scope'),
            message: t('errors.fixedOnlyModel')
          })
        }
        const value = toHundredths(entry.value)
        if (value === null || value <= 0) {
          ctx.addIssue({
            code: 'custom',
            path: at('value'),
            message: t('errors.value')
          })
        } else if (values.kind === 'PERCENT_OFF' && value >= 10000) {
          ctx.addIssue({
            code: 'custom',
            path: at('value'),
            message: t('errors.percent')
          })
        }
        const limit = entry.unitLimit.trim()
        if (entry.scope === 'MODEL' && limit) {
          const n = Number(limit)
          if (!Number.isInteger(n) || n <= 0 || n > 1_000_000) {
            ctx.addIssue({
              code: 'custom',
              path: at('unitLimit'),
              message: t('errors.limit')
            })
          } else {
            const before = original?.targets.find(
              (x) => x.id === entry.id
            )?.unitLimit
            if (before != null && n < before) {
              ctx.addIssue({
                code: 'custom',
                path: at('unitLimit'),
                message: t('errors.limitDecrease', { limit: before })
              })
            }
          }
        }
      })
    })
}

function PricePreview({
  kind,
  value,
  base
}: {
  kind: PromotionKind
  value: string
  base: string
}) {
  const t = useTranslations('Promotions.form.preview')
  const f = useFormatters()
  if (!value.trim()) return null
  const final = finalPrice(kind, value, base)
  return (
    <p
      data-testid="price-preview"
      aria-live="polite"
      className={
        final
          ? 'bg-primary/5 text-foreground rounded-lg px-3 py-2 text-sm'
          : 'bg-muted text-muted-foreground rounded-lg px-3 py-2 text-sm'
      }
    >
      <span className="text-muted-foreground mr-1.5 text-xs font-semibold uppercase">
        {t('label')}
      </span>
      {final
        ? t('result', { base: f.currency(base), final: f.currency(final) })
        : t('noEffect', { base: f.currency(base) })}
    </p>
  )
}

function TargetCard({
  form,
  index,
  structureLocked,
  allLocked,
  canRemove,
  onRemove,
  modelOptions,
  categoryOptions,
  basePriceOf
}: {
  form: UseFormReturn<PromotionFormValues>
  index: number
  structureLocked: boolean
  allLocked: boolean
  canRemove: boolean
  onRemove: () => void
  modelOptions: ComboboxOption[]
  categoryOptions: ComboboxOption[]
  basePriceOf: (modelId: string) => string | null
}) {
  const t = useTranslations('Promotions.form')
  const kind = form.watch('kind')
  const target = form.watch(`targets.${index}`)
  const isModel = target.scope === 'MODEL'
  const base =
    isModel && target.productModelId ? basePriceOf(target.productModelId) : null

  const changeScope = (scope: TargetScope) => {
    form.setValue(`targets.${index}.scope`, scope, { shouldDirty: true })
    if (scope !== 'MODEL') {
      // Percentual só: categoria e catálogo todo não têm preço fixo nem limite.
      form.setValue(`targets.${index}.unitLimit`, '', { shouldDirty: true })
      form.setValue(`targets.${index}.productModelId`, '', {
        shouldDirty: true
      })
      if (kind === 'FIXED_PRICE') {
        form.setValue('kind', 'PERCENT_OFF', { shouldDirty: true })
      }
    }
  }

  return (
    <div className="border-input space-y-3 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {t('targetN', { n: index + 1 })}
        </span>
        {canRemove && !structureLocked && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 md:min-h-9"
            onClick={onRemove}
          >
            <Trash2 />
            {t('removeTarget')}
          </Button>
        )}
      </div>

      <FormField
        control={form.control}
        name={`targets.${index}.scope`}
        label={t('scope.label')}
        render={({ field }) => (
          <fieldset
            disabled={structureLocked}
            className="m-0 min-w-0 border-0 p-0"
          >
            <FormChoiceGroup
              {...field}
              onChange={changeScope}
              className="@sm/form:grid-cols-3 @lg/form:grid-cols-3"
              options={SCOPES.map((scope) => ({
                value: scope,
                label: t(`scope.${scope}`)
              }))}
            />
          </fieldset>
        )}
      />

      {target.scope === 'MODEL' && (
        <FormField
          control={form.control}
          name={`targets.${index}.productModelId`}
          label={t('model')}
          required
          render={({ field }) => (
            <FormCombobox
              {...field}
              disabled={structureLocked}
              options={modelOptions}
              placeholder={t('modelPlaceholder')}
              searchPlaceholder={t('modelSearch')}
              emptyText={t('empty')}
              fallbackLabel={target.productModelId}
            />
          )}
        />
      )}
      {target.scope === 'CATEGORY' && (
        <FormField
          control={form.control}
          name={`targets.${index}.categoryId`}
          label={t('category')}
          required
          render={({ field }) => (
            <FormCombobox
              {...field}
              disabled={structureLocked}
              options={categoryOptions}
              placeholder={t('categoryPlaceholder')}
              searchPlaceholder={t('categorySearch')}
              emptyText={t('empty')}
              fallbackLabel={target.categoryId}
            />
          )}
        />
      )}

      <FormRow>
        <FormField
          control={form.control}
          name={`targets.${index}.value`}
          label={kind === 'FIXED_PRICE' ? t('fixedValue') : t('percentValue')}
          required
          render={({ field }) => (
            <FormInput
              {...field}
              inputMode="decimal"
              disabled={structureLocked}
              prefix={kind === 'FIXED_PRICE' ? 'R$' : undefined}
              suffix={kind === 'PERCENT_OFF' ? '%' : undefined}
            />
          )}
        />
        {isModel && (
          <FormField
            control={form.control}
            name={`targets.${index}.unitLimit`}
            label={t('limit')}
            optional
            hint={t('limitHint')}
            render={({ field }) => (
              <FormInput
                {...field}
                inputMode="numeric"
                disabled={allLocked}
                suffix="un"
              />
            )}
          />
        )}
      </FormRow>

      {base && <PricePreview kind={kind} value={target.value} base={base} />}
    </div>
  )
}

type Props = {
  open: boolean
  onClose: () => void
  /** Edição de uma promoção existente. */
  promotion?: PromotionDto | null
  /** Rascunho de "Duplicar" (não salvo): abre preenchido e salva por criação. */
  draft?: PromotionDraftDto | null
  /** Salva; se o servidor recusar (400), o erro sobe e aparece no formulário. */
  onSubmit: (values: PromotionFormValues) => Promise<unknown>
}

/**
 * Formulário de promoção (painel lateral). Troca de alvo mostra/esconde preço
 * fixo e limite; depois do início trava alvo e valor, e só o limite sobe.
 * Monte com `key` diferente para cada promoção/rascunho aberto.
 */
export function PromotionFormDialog({
  open,
  onClose,
  promotion,
  draft,
  onSubmit
}: Props) {
  const t = useTranslations('Promotions.form')
  const tRoot = useTranslations('Promotions')
  const tCampaigns = useTranslations('Campaigns.select')
  const f = useFormatters()
  const [error, setError] = useState<string | null>(null)
  const { data: models, isLoading: loadingModels } = useGetModels()
  const { data: categories } = useGetCategories()
  const locks = promotion
    ? editLocks(promotion)
    : { structure: false, all: false }

  const schema = useMemo(() => buildSchema(t, promotion), [t, promotion])
  const form = useForm<PromotionFormValues>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: promotion
      ? promotionToValues(promotion)
      : draft
        ? draftToValues(draft)
        : emptyPromotionValues()
  })
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'targets'
  })
  const targets = form.watch('targets')
  const kind = form.watch('kind')

  const modelOptions = useMemo<ComboboxOption[]>(
    () =>
      (models ?? [])
        .filter((model) => model.status !== 'ARCHIVED')
        .map((model) => ({
          value: model.id,
          label: model.name.value,
          description: f.currency(model.suggestedPrice.value)
        })),
    [models, f]
  )
  const categoryOptions = useMemo<ComboboxOption[]>(
    () =>
      (categories ?? []).map((category) => ({
        value: category.id,
        label: category.name.value
      })),
    [categories]
  )
  const basePriceOf = (modelId: string) =>
    models?.find((model) => model.id === modelId)?.suggestedPrice.value ?? null

  const kindOptions = KINDS.filter(
    (option) =>
      option === 'PERCENT_OFF' ||
      targets.every((entry) => entry.scope === 'MODEL')
  ).map((option) => ({ value: option, label: tRoot(`kinds.${option}`) }))

  const handleClose = () => {
    setError(null)
    onClose()
  }

  const submit = async (values: PromotionFormValues) => {
    setError(null)
    try {
      await onSubmit(values)
      onClose()
    } catch (e) {
      setError(promotionErrorMessage(e, tRoot('toast.error')))
    }
  }

  const lockNotice = locks.all
    ? t('locked.ended')
    : locks.structure
      ? t('locked.started')
      : null

  return (
    <FormShell
      variant="sheet"
      open={open}
      onClose={handleClose}
      form={form}
      onSubmit={submit}
      title={promotion ? t('editTitle') : t('createTitle')}
      description={t('description')}
      submitLabel={promotion ? t('save') : t('create')}
      cancelLabel={t('cancel')}
      error={error}
      isSubmitting={form.formState.isSubmitting}
      sections={[
        {
          id: 'basics',
          title: t('sections.basics'),
          stepLabel: t('short.basics'),
          icon: Tag,
          fields: ['name', 'campaignId', 'kind', 'startsAt', 'endsAt'],
          content: (
            <>
              {lockNotice && (
                <p
                  role="note"
                  className="bg-badge-5 text-badge-text-5 rounded-lg px-3 py-2 text-sm"
                >
                  {lockNotice}
                </p>
              )}
              <FormField
                control={form.control}
                name="name"
                label={t('name')}
                required
                render={({ field }) => (
                  <FormInput
                    {...field}
                    maxLength={120}
                    placeholder={t('namePlaceholder')}
                  />
                )}
              />
              <FormField
                control={form.control}
                name="campaignId"
                label={tRoot('campaign')}
                optional
                hint={tCampaigns('hint')}
                render={({ field }) => (
                  <CampaignSelect
                    {...field}
                    currentName={promotion?.campaignName}
                    disabled={locks.all}
                    onPick={(picked) => {
                      if (!locks.structure) applyCampaignWindow(form, picked)
                    }}
                  />
                )}
              />
              <FormField
                control={form.control}
                name="kind"
                label={t('kind')}
                hint={t(`kindHint.${kind}`)}
                render={({ field }) => (
                  <fieldset
                    disabled={locks.structure}
                    className="m-0 min-w-0 border-0 p-0"
                  >
                    <FormChoiceGroup
                      {...field}
                      options={kindOptions}
                      className="@sm/form:grid-cols-2 @lg/form:grid-cols-2"
                    />
                  </fieldset>
                )}
              />
              <FormRow>
                <FormField
                  control={form.control}
                  name="startsAt"
                  label={t('startsAt')}
                  required
                  render={({ field }) => (
                    <FormDateTimePicker {...field} disabled={locks.structure} />
                  )}
                />
                <FormField
                  control={form.control}
                  name="endsAt"
                  label={t('endsAt')}
                  required
                  render={({ field }) => (
                    <FormDateTimePicker {...field} disabled={locks.all} />
                  )}
                />
              </FormRow>
            </>
          ),
          summary: (
            <FormSummary
              items={[
                { label: t('name'), value: form.getValues('name') },
                {
                  label: t('startsAt'),
                  value: f.dateTime(form.getValues('startsAt'))
                },
                {
                  label: t('endsAt'),
                  value: f.dateTime(form.getValues('endsAt'))
                }
              ]}
            />
          )
        },
        {
          id: 'targets',
          title: t('sections.targets'),
          stepLabel: t('short.targets'),
          icon: Target,
          fields: ['targets'],
          content: (
            <>
              {fields.map((item, index) => (
                <TargetCard
                  key={item.id}
                  form={form}
                  index={index}
                  structureLocked={locks.structure}
                  allLocked={locks.all}
                  canRemove={fields.length > 1}
                  onRemove={() => remove(index)}
                  modelOptions={modelOptions}
                  categoryOptions={categoryOptions}
                  basePriceOf={basePriceOf}
                />
              ))}
              {!locks.structure && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full md:min-h-9"
                  disabled={loadingModels}
                  onClick={() => append(emptyTarget())}
                >
                  <Plus />
                  {t('addTarget')}
                </Button>
              )}
            </>
          ),
          summary: (
            <FormSummary
              items={targets.map((entry, index) => ({
                label: t('targetN', { n: index + 1 }),
                value: t(`scope.${entry.scope}`) + ` · ${entry.value}`
              }))}
            />
          )
        }
      ]}
    />
  )
}
