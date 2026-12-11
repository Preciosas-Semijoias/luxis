'use client'

import { useMemo, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Layers, Plus, ShieldCheck, Tag, Trash2, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { z } from 'zod'
import type { CartRuleDraftDto, CartRuleDto } from '@/api/model'
import {
  type ComboboxOption,
  FormCheckboxCard,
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
import { cartRuleErrorMessage } from '@/hooks/use-cart-rules'
import { useGetCategories } from '@/hooks/use-categories'
import { useGetCustomers } from '@/hooks/use-customers'
import { useGetModels } from '@/hooks/use-product-models'
import {
  CART_RULE_KINDS,
  type CartRuleFormValues,
  cartRuleToValues,
  draftToValues,
  editLocks,
  emptyBundleItem,
  emptyCartRuleValues,
  emptyTier,
  type ExampleLine,
  previewBundle,
  previewCart,
  type RulePreview
} from '@/lib/cart-rules'
import { toHundredths } from '@/lib/promotions'
import { useFormatters } from '@/lib/use-formatters'

type Translate = ReturnType<typeof useTranslations<'CartRules.form'>>

const MAX_USES = 1_000_000
const CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/
const intOf = (raw: string) => (/^\d+$/.test(raw.trim()) ? Number(raw) : null)

function buildSchema(t: Translate, original: CartRuleDto | null | undefined) {
  const text = z.string()
  return z
    .object({
      name: z.string().trim().min(1, t('errors.name')).max(120),
      campaignId: z.string(),
      code: text,
      kind: z.enum(['ORDER_DISCOUNT', 'BUY_X_GET_Y', 'BUNDLE']),
      startsAt: z.string().min(1, t('errors.startsAt')),
      endsAt: z.string().min(1, t('errors.endsAt')),
      scopeMode: z.enum(['ALL', 'SELECT']),
      models: z.array(text),
      categories: z.array(text),
      excludePromoted: z.boolean(),
      stackable: z.boolean(),
      priority: text,
      maxUses: text,
      perCustomerUses: text,
      firstPurchaseOnly: z.boolean(),
      minOrderTotal: text,
      minItems: text,
      customerIds: z.array(text),
      discountKind: z.enum(['PERCENT', 'AMOUNT']),
      value: text,
      maxDiscount: text,
      tiersBy: z.enum(['NONE', 'ITEMS', 'TOTAL']),
      tiers: z.array(z.object({ min: text, value: text })),
      buy: text,
      get: text,
      percentOff: text,
      bundleItems: z.array(z.object({ productModelId: text, quantity: text })),
      bundlePrice: text
    })
    .superRefine((v, ctx) => {
      const add = (path: (string | number)[], message: string) =>
        ctx.addIssue({ code: 'custom', path, message })
      const money = (raw: string) => {
        const n = toHundredths(raw)
        return n === null || n <= 0 ? null : n
      }

      if (
        v.startsAt &&
        v.endsAt &&
        new Date(v.endsAt).getTime() <= new Date(v.startsAt).getTime()
      ) {
        add(['endsAt'], t('errors.endsBeforeStart'))
      }
      if (v.code.trim() && !CODE_PATTERN.test(v.code.trim().toUpperCase())) {
        add(['code'], t('errors.code'))
      }

      if (v.kind === 'ORDER_DISCOUNT') {
        const percent = v.discountKind === 'PERCENT'
        const checkValue = (raw: string, path: (string | number)[]) => {
          const n = money(raw)
          if (n === null) add(path, t('errors.value'))
          else if (percent && n >= 10000) add(path, t('errors.percent'))
        }
        checkValue(v.value, ['value'])
        if (percent && v.maxDiscount.trim() && money(v.maxDiscount) === null) {
          add(['maxDiscount'], t('errors.value'))
        }
        if (v.tiersBy !== 'NONE') {
          if (v.tiers.length === 0) add(['tiers'], t('errors.tiers'))
          let previous = 0
          v.tiers.forEach((tier, i) => {
            const min =
              v.tiersBy === 'ITEMS' ? intOf(tier.min) : money(tier.min)
            if (min === null || min <= 0) {
              add(['tiers', i, 'min'], t('errors.tierMin'))
            } else if (min <= previous) {
              add(['tiers', i, 'min'], t('errors.tiersOrder'))
            } else previous = min
            checkValue(tier.value, ['tiers', i, 'value'])
          })
        }
      } else if (v.kind === 'BUY_X_GET_Y') {
        for (const key of ['buy', 'get'] as const) {
          const n = intOf(v[key])
          if (n === null || n < 1 || n > 1000) add([key], t('errors.factor'))
        }
        const off = v.percentOff.trim() ? toHundredths(v.percentOff) : 10000
        if (off === null || off <= 0 || off > 10000) {
          add(['percentOff'], t('errors.percentOff'))
        }
      } else {
        const seen = new Set<string>()
        let units = 0
        v.bundleItems.forEach((item, i) => {
          if (!item.productModelId)
            add(['bundleItems', i, 'productModelId'], t('errors.bundleModel'))
          else if (seen.has(item.productModelId))
            add(['bundleItems', i, 'productModelId'], t('errors.bundleDupe'))
          seen.add(item.productModelId)
          const q = intOf(item.quantity)
          if (q === null || q < 1 || q > 1000)
            add(['bundleItems', i, 'quantity'], t('errors.bundleQty'))
          else units += q
        })
        if (
          v.bundleItems.length === 0 ||
          (units > 0 &&
            units < 2 &&
            v.bundleItems.every((x) => x.productModelId))
        ) {
          add(['bundleItems'], t('errors.bundleMin'))
        }
        if (money(v.bundlePrice) === null)
          add(['bundlePrice'], t('errors.value'))
      }

      if (
        v.scopeMode === 'SELECT' &&
        v.models.length + v.categories.length === 0
      ) {
        add(['models'], t('errors.scopeEmpty'))
      }
      const prio = intOf(v.priority)
      if (prio === null || prio > 10_000)
        add(['priority'], t('errors.priority'))
      const uses: [keyof CartRuleFormValues, number | null | undefined][] = [
        ['maxUses', original?.maxUses],
        ['perCustomerUses', original?.perCustomerUses]
      ]
      for (const [key, before] of uses) {
        const raw = String(v[key]).trim()
        if (!raw) continue
        const n = intOf(raw)
        if (n === null || n < 1 || n > MAX_USES) {
          add([key], t('errors.uses'))
        } else if (
          original &&
          editLocks(original).structure &&
          before != null &&
          n < before
        ) {
          add([key], t('errors.usesDecrease', { limit: before }))
        }
      }
      if (v.minOrderTotal.trim() && money(v.minOrderTotal) === null) {
        add(['minOrderTotal'], t('errors.value'))
      }
      if (v.minItems.trim()) {
        const n = intOf(v.minItems)
        if (n === null || n < 1) add(['minItems'], t('errors.minItems'))
      }
    })
}

/** Lista de ids escolhidos um a um (combobox) com os chips para remover. */
function IdListPicker({
  value,
  onChange,
  options,
  disabled,
  placeholder,
  searchPlaceholder,
  emptyText,
  removeLabel
}: {
  value: string[]
  onChange: (ids: string[]) => void
  options: ComboboxOption[]
  disabled?: boolean
  placeholder: string
  searchPlaceholder: string
  emptyText: string
  removeLabel: (name: string) => string
}) {
  const label = (id: string) => options.find((o) => o.value === id)?.label ?? id
  return (
    <div className="space-y-2">
      <FormCombobox
        value=""
        onChange={(id) => id && !value.includes(id) && onChange([...value, id])}
        options={options.filter((o) => !value.includes(o.value))}
        placeholder={placeholder}
        searchPlaceholder={searchPlaceholder}
        emptyText={emptyText}
        disabled={disabled}
      />
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((id) => (
            <li
              key={id}
              className="bg-muted flex min-h-9 items-center gap-1 rounded-full pr-1 pl-3 text-sm"
            >
              <span className="max-w-48 truncate">{label(id)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 rounded-full"
                disabled={disabled}
                aria-label={removeLabel(label(id))}
                onClick={() => onChange(value.filter((x) => x !== id))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PreviewBox({
  values,
  priceOf
}: {
  values: CartRuleFormValues
  priceOf: (modelId: string) => string | null
}) {
  const t = useTranslations('CartRules.form.preview')
  const f = useFormatters()
  const [lines, setLines] = useState<ExampleLine[]>([
    { price: '100', quantity: '3' }
  ])
  const isBundle = values.kind === 'BUNDLE'
  const result: RulePreview = isBundle
    ? previewBundle(values, priceOf)
    : previewCart(values, lines)
  const setLine = (index: number, patch: Partial<ExampleLine>) =>
    setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)))
  const money = (cents: number) => f.currency(cents / 100)

  return (
    <div
      data-testid="rule-preview"
      aria-live="polite"
      className="border-input space-y-3 rounded-lg border p-3"
    >
      <div>
        <p className="text-sm font-medium">{t('label')}</p>
        <p className="text-muted-foreground text-xs">
          {isBundle ? t('bundleHint') : t('hint')}
        </p>
      </div>
      {!isBundle && (
        <div className="space-y-2">
          {lines.map((line, index) => (
            <FormRow key={index}>
              <div className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">
                  {t('price', { n: index + 1 })}
                </span>
                <FormInput
                  inputMode="decimal"
                  prefix="R$"
                  aria-label={t('price', { n: index + 1 })}
                  value={line.price}
                  onChange={(e) => setLine(index, { price: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">
                  {t('quantity', { n: index + 1 })}
                </span>
                <FormInput
                  inputMode="numeric"
                  suffix="un"
                  aria-label={t('quantity', { n: index + 1 })}
                  value={line.quantity}
                  onChange={(e) => setLine(index, { quantity: e.target.value })}
                />
              </div>
            </FormRow>
          ))}
          {lines.length < 3 && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full md:min-h-9"
              onClick={() =>
                setLines((all) => [...all, { price: '', quantity: '1' }])
              }
            >
              <Plus />
              {t('addLine')}
            </Button>
          )}
        </div>
      )}
      <p
        className={
          result.discountCents > 0
            ? 'bg-primary/5 rounded-lg px-3 py-2 text-sm'
            : 'bg-muted text-muted-foreground rounded-lg px-3 py-2 text-sm'
        }
      >
        {result.discountCents > 0
          ? t('result', {
              subtotal: money(result.subtotalCents),
              discount: money(result.discountCents),
              total: money(result.totalCents)
            })
          : t(`reasons.${result.reason ?? 'NO_EFFECT'}`)}
      </p>
    </div>
  )
}

type Props = {
  open: boolean
  onClose: () => void
  /** Edição de uma regra existente. */
  rule?: CartRuleDto | null
  /** Rascunho de "Duplicar" (não salvo): abre preenchido e salva por criação. */
  draft?: CartRuleDraftDto | null
  /** Salva; se o servidor recusar (400/409), o erro sobe e aparece no formulário. */
  onSubmit: (values: CartRuleFormValues) => Promise<unknown>
}

/**
 * Formulário de regra/cupom (painel lateral, em passos). Mostra só os campos
 * do tipo; depois do início trava quase tudo (nome, fim e aumento dos limites
 * de uso continuam); encerrada à mão, só o nome. Monte com `key` diferente
 * para cada regra/rascunho aberto.
 */
export function CartRuleFormDialog({
  open,
  onClose,
  rule,
  draft,
  onSubmit
}: Props) {
  const t = useTranslations('CartRules.form')
  const tRoot = useTranslations('CartRules')
  const tCampaigns = useTranslations('Campaigns.select')
  const f = useFormatters()
  const [error, setError] = useState<string | null>(null)
  const { data: models } = useGetModels()
  const { data: categories } = useGetCategories()
  const { data: customers } = useGetCustomers()
  const locks = rule ? editLocks(rule) : { structure: false, all: false }

  const schema = useMemo(() => buildSchema(t, rule), [t, rule])
  const form = useForm<CartRuleFormValues>({
    resolver: zodResolver(schema) as never,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: rule
      ? cartRuleToValues(rule)
      : draft
        ? draftToValues(draft)
        : emptyCartRuleValues()
  })
  const tiers = useFieldArray({ control: form.control, name: 'tiers' })
  const bundleItems = useFieldArray({
    control: form.control,
    name: 'bundleItems'
  })
  const values = form.watch()
  const { kind, discountKind, tiersBy, scopeMode } = values

  const modelOptions = useMemo<ComboboxOption[]>(
    () =>
      (models ?? [])
        .filter((m) => m.status !== 'ARCHIVED')
        .map((m) => ({
          value: m.id,
          label: m.name.value,
          description: f.currency(m.suggestedPrice.value)
        })),
    [models, f]
  )
  const categoryOptions = useMemo<ComboboxOption[]>(
    () => (categories ?? []).map((c) => ({ value: c.id, label: c.name.value })),
    [categories]
  )
  const customerOptions = useMemo<ComboboxOption[]>(
    () => (customers ?? []).map((c) => ({ value: c.id, label: c.name.value })),
    [customers]
  )
  const priceOf = (modelId: string) =>
    models?.find((m) => m.id === modelId)?.suggestedPrice.value ?? null

  const handleClose = () => {
    setError(null)
    onClose()
  }
  const submit = async (next: CartRuleFormValues) => {
    setError(null)
    try {
      await onSubmit(next)
      onClose()
    } catch (e) {
      setError(cartRuleErrorMessage(e, tRoot('toast.error')))
    }
  }

  const lockNotice = locks.all
    ? t('locked.ended')
    : locks.structure
      ? t('locked.started')
      : null
  const fixed = locks.structure
  const usesLocked = (before: number | null | undefined) =>
    locks.all || (locks.structure && before === null)

  const percent = discountKind === 'PERCENT'
  const byItems = tiersBy === 'ITEMS'

  return (
    <FormShell
      variant="sheet"
      open={open}
      onClose={handleClose}
      form={form}
      onSubmit={submit}
      title={rule ? t('editTitle') : t('createTitle')}
      description={t('description')}
      submitLabel={rule ? t('save') : t('create')}
      cancelLabel={t('cancel')}
      error={error}
      isSubmitting={form.formState.isSubmitting}
      sections={[
        {
          id: 'basics',
          title: t('sections.basics'),
          stepLabel: t('short.basics'),
          icon: Tag,
          fields: ['name', 'code', 'campaignId', 'kind', 'startsAt', 'endsAt'],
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
                name="code"
                label={t('code')}
                optional
                hint={t('codeHint')}
                render={({ field }) => (
                  <FormInput
                    {...field}
                    onChange={(event) => {
                      field.onChange(event)
                      // padrão da spec: cupom vale 1 uso por cliente. Só mexe
                      // no limite enquanto a pessoa não o preencheu (vazio ou o
                      // 1 que o próprio formulário pôs) e só em regra nova.
                      if (rule) return
                      const hasCode = event.target.value.trim() !== ''
                      const per = form.getValues('perCustomerUses')
                      if (hasCode && per === '')
                        form.setValue('perCustomerUses', '1')
                      else if (!hasCode && per === '1')
                        form.setValue('perCustomerUses', '')
                    }}
                    maxLength={32}
                    disabled={fixed}
                    placeholder="NATAL10"
                    className="uppercase"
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
                    currentName={rule?.campaignName}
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
                    disabled={fixed}
                    className="m-0 min-w-0 border-0 p-0"
                  >
                    <FormChoiceGroup
                      {...field}
                      className="@sm/form:grid-cols-3 @lg/form:grid-cols-3"
                      options={CART_RULE_KINDS.map((k) => ({
                        value: k,
                        label: tRoot(`kinds.${k}`)
                      }))}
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
                    <FormDateTimePicker {...field} disabled={fixed} />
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
                { label: t('name'), value: values.name },
                { label: t('kind'), value: tRoot(`kinds.${kind}`) },
                { label: t('code'), value: values.code || tRoot('automatic') }
              ]}
            />
          )
        },
        {
          id: 'rule',
          title: t('sections.rule'),
          stepLabel: t('short.rule'),
          icon: Layers,
          fields: [
            'value',
            'maxDiscount',
            'tiers',
            'buy',
            'get',
            'percentOff',
            'bundleItems',
            'bundlePrice'
          ],
          content: (
            <fieldset
              disabled={fixed}
              className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
            >
              {kind === 'ORDER_DISCOUNT' && (
                <>
                  <FormField
                    control={form.control}
                    name="discountKind"
                    label={t('discountKind')}
                    render={({ field }) => (
                      <FormChoiceGroup
                        {...field}
                        className="@sm/form:grid-cols-2 @lg/form:grid-cols-2"
                        options={[
                          {
                            value: 'PERCENT',
                            label: t('discountKinds.PERCENT')
                          },
                          { value: 'AMOUNT', label: t('discountKinds.AMOUNT') }
                        ]}
                      />
                    )}
                  />
                  <FormRow>
                    <FormField
                      control={form.control}
                      name="value"
                      label={percent ? t('valuePercent') : t('valueAmount')}
                      required
                      render={({ field }) => (
                        <FormInput
                          {...field}
                          inputMode="decimal"
                          prefix={percent ? undefined : 'R$'}
                          suffix={percent ? '%' : undefined}
                        />
                      )}
                    />
                    {percent && (
                      <FormField
                        control={form.control}
                        name="maxDiscount"
                        label={t('maxDiscount')}
                        optional
                        hint={t('maxDiscountHint')}
                        render={({ field }) => (
                          <FormInput
                            {...field}
                            inputMode="decimal"
                            prefix="R$"
                          />
                        )}
                      />
                    )}
                  </FormRow>
                  <FormField
                    control={form.control}
                    name="tiersBy"
                    label={t('tiersBy')}
                    hint={t('tiersHint')}
                    render={({ field }) => (
                      <FormChoiceGroup
                        {...field}
                        onChange={(next) => {
                          field.onChange(next)
                          if (next !== 'NONE' && tiers.fields.length === 0) {
                            tiers.append(emptyTier())
                          }
                        }}
                        className="@sm/form:grid-cols-3 @lg/form:grid-cols-3"
                        options={(['NONE', 'ITEMS', 'TOTAL'] as const).map(
                          (o) => ({
                            value: o,
                            label: t(`tiersByOptions.${o}`)
                          })
                        )}
                      />
                    )}
                  />
                  {tiersBy !== 'NONE' && (
                    <>
                      {tiers.fields.map((item, index) => (
                        <div
                          key={item.id}
                          className="border-input space-y-3 rounded-lg border p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium">
                              {t('tierN', { n: index + 1 })}
                            </span>
                            {tiers.fields.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-11 md:min-h-9"
                                onClick={() => tiers.remove(index)}
                              >
                                <Trash2 />
                                {t('removeTier')}
                              </Button>
                            )}
                          </div>
                          <FormRow>
                            <FormField
                              control={form.control}
                              name={`tiers.${index}.min`}
                              label={
                                byItems ? t('tierMinItems') : t('tierMinTotal')
                              }
                              required
                              render={({ field }) => (
                                <FormInput
                                  {...field}
                                  inputMode={byItems ? 'numeric' : 'decimal'}
                                  prefix={byItems ? undefined : 'R$'}
                                  suffix={byItems ? 'un' : undefined}
                                />
                              )}
                            />
                            <FormField
                              control={form.control}
                              name={`tiers.${index}.value`}
                              label={
                                percent
                                  ? t('tierValuePercent')
                                  : t('tierValueAmount')
                              }
                              required
                              render={({ field }) => (
                                <FormInput
                                  {...field}
                                  inputMode="decimal"
                                  prefix={percent ? undefined : 'R$'}
                                  suffix={percent ? '%' : undefined}
                                />
                              )}
                            />
                          </FormRow>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full md:min-h-9"
                        onClick={() => tiers.append(emptyTier())}
                      >
                        <Plus />
                        {t('addTier')}
                      </Button>
                    </>
                  )}
                </>
              )}

              {kind === 'BUY_X_GET_Y' && (
                <>
                  <FormRow>
                    <FormField
                      control={form.control}
                      name="buy"
                      label={t('buy')}
                      required
                      render={({ field }) => (
                        <FormInput
                          {...field}
                          type="number"
                          min={1}
                          inputMode="numeric"
                          suffix="un"
                        />
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="get"
                      label={t('get')}
                      required
                      render={({ field }) => (
                        <FormInput
                          {...field}
                          type="number"
                          min={1}
                          inputMode="numeric"
                          suffix="un"
                        />
                      )}
                    />
                  </FormRow>
                  <FormField
                    control={form.control}
                    name="percentOff"
                    label={t('percentOff')}
                    hint={t('percentOffHint')}
                    render={({ field }) => (
                      <FormInput {...field} inputMode="decimal" suffix="%" />
                    )}
                  />
                </>
              )}

              {kind === 'BUNDLE' && (
                <>
                  {bundleItems.fields.map((item, index) => (
                    <div
                      key={item.id}
                      className="border-input space-y-3 rounded-lg border p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">
                          {t('bundleItemN', { n: index + 1 })}
                        </span>
                        {bundleItems.fields.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-h-11 md:min-h-9"
                            onClick={() => bundleItems.remove(index)}
                          >
                            <Trash2 />
                            {t('removeBundleItem')}
                          </Button>
                        )}
                      </div>
                      <FormField
                        control={form.control}
                        name={`bundleItems.${index}.productModelId`}
                        label={t('bundleModel')}
                        required
                        render={({ field }) => (
                          <FormCombobox
                            {...field}
                            options={modelOptions}
                            placeholder={t('modelPlaceholder')}
                            searchPlaceholder={t('modelSearch')}
                            emptyText={t('empty')}
                            fallbackLabel={
                              values.bundleItems[index]?.productModelId
                            }
                          />
                        )}
                      />
                      <FormField
                        control={form.control}
                        name={`bundleItems.${index}.quantity`}
                        label={t('bundleQuantity')}
                        required
                        render={({ field }) => (
                          <FormInput
                            {...field}
                            inputMode="numeric"
                            suffix="un"
                          />
                        )}
                      />
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full md:min-h-9"
                    onClick={() => bundleItems.append(emptyBundleItem())}
                  >
                    <Plus />
                    {t('addBundleItem')}
                  </Button>
                  <FormField
                    control={form.control}
                    name="bundlePrice"
                    label={t('bundlePrice')}
                    required
                    hint={t('bundlePriceHint')}
                    render={({ field }) => (
                      <FormInput {...field} inputMode="decimal" prefix="R$" />
                    )}
                  />
                </>
              )}

              <PreviewBox values={values} priceOf={priceOf} />
            </fieldset>
          ),
          summary: (
            <FormSummary
              items={[
                { label: t('kind'), value: tRoot(`kinds.${kind}`) },
                {
                  label: t('sections.rule'),
                  value:
                    kind === 'ORDER_DISCOUNT'
                      ? `${values.value}${percent ? '%' : ' R$'}`
                      : kind === 'BUY_X_GET_Y'
                        ? `${values.buy} + ${values.get}`
                        : `R$ ${values.bundlePrice}`
                }
              ]}
            />
          )
        },
        {
          id: 'conditions',
          title: t('sections.conditions'),
          stepLabel: t('short.conditions'),
          icon: ShieldCheck,
          fields: [
            'models',
            'categories',
            'priority',
            'maxUses',
            'perCustomerUses',
            'minOrderTotal',
            'minItems'
          ],
          content: (
            <>
              <fieldset
                disabled={fixed}
                className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
              >
                <FormField
                  control={form.control}
                  name="scopeMode"
                  label={t('scope.label')}
                  hint={kind === 'BUNDLE' ? t('scope.bundleHint') : undefined}
                  render={({ field }) => (
                    <FormChoiceGroup
                      {...field}
                      className="@sm/form:grid-cols-2 @lg/form:grid-cols-2"
                      options={[
                        { value: 'ALL', label: t('scope.ALL') },
                        { value: 'SELECT', label: t('scope.SELECT') }
                      ]}
                    />
                  )}
                />
                {scopeMode === 'SELECT' && (
                  <>
                    <FormField
                      control={form.control}
                      name="models"
                      label={t('scope.models')}
                      render={({ field }) => (
                        <IdListPicker
                          value={field.value}
                          onChange={field.onChange}
                          options={modelOptions}
                          placeholder={t('modelPlaceholder')}
                          searchPlaceholder={t('modelSearch')}
                          emptyText={t('empty')}
                          removeLabel={(name) => t('remove', { name })}
                        />
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="categories"
                      label={t('scope.categories')}
                      render={({ field }) => (
                        <IdListPicker
                          value={field.value}
                          onChange={field.onChange}
                          options={categoryOptions}
                          placeholder={t('categoryPlaceholder')}
                          searchPlaceholder={t('categorySearch')}
                          emptyText={t('empty')}
                          removeLabel={(name) => t('remove', { name })}
                        />
                      )}
                    />
                  </>
                )}
                <FormCheckboxCard
                  checked={values.excludePromoted}
                  onCheckedChange={(v) =>
                    form.setValue('excludePromoted', v, { shouldDirty: true })
                  }
                  label={t('excludePromoted')}
                  description={t('excludePromotedHint')}
                />
                <FormCheckboxCard
                  checked={values.stackable}
                  onCheckedChange={(v) =>
                    form.setValue('stackable', v, { shouldDirty: true })
                  }
                  label={t('stackable')}
                  description={t('stackableHint')}
                />
                <FormField
                  control={form.control}
                  name="priority"
                  label={t('priority')}
                  hint={t('priorityHint')}
                  render={({ field }) => (
                    <FormInput {...field} inputMode="numeric" />
                  )}
                />
                <FormRow>
                  <FormField
                    control={form.control}
                    name="minOrderTotal"
                    label={t('minOrderTotal')}
                    optional
                    render={({ field }) => (
                      <FormInput {...field} inputMode="decimal" prefix="R$" />
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="minItems"
                    label={t('minItems')}
                    optional
                    render={({ field }) => (
                      <FormInput {...field} inputMode="numeric" suffix="un" />
                    )}
                  />
                </FormRow>
                <FormCheckboxCard
                  checked={values.firstPurchaseOnly}
                  onCheckedChange={(v) =>
                    form.setValue('firstPurchaseOnly', v, { shouldDirty: true })
                  }
                  label={t('firstPurchaseOnly')}
                  description={t('firstPurchaseOnlyHint')}
                />
                <FormField
                  control={form.control}
                  name="customerIds"
                  label={t('customers')}
                  optional
                  hint={t('customersHint')}
                  render={({ field }) => (
                    <IdListPicker
                      value={field.value}
                      onChange={field.onChange}
                      options={customerOptions}
                      placeholder={t('customerPlaceholder')}
                      searchPlaceholder={t('customerSearch')}
                      emptyText={t('empty')}
                      removeLabel={(name) => t('remove', { name })}
                    />
                  )}
                />
              </fieldset>
              <FormRow>
                <FormField
                  control={form.control}
                  name="maxUses"
                  label={t('maxUses')}
                  optional
                  hint={t('maxUsesHint')}
                  render={({ field }) => (
                    <FormInput
                      {...field}
                      inputMode="numeric"
                      disabled={usesLocked(rule?.maxUses)}
                    />
                  )}
                />
                <FormField
                  control={form.control}
                  name="perCustomerUses"
                  label={t('perCustomerUses')}
                  optional
                  hint={t('perCustomerUsesHint')}
                  render={({ field }) => (
                    <FormInput
                      {...field}
                      inputMode="numeric"
                      disabled={usesLocked(rule?.perCustomerUses)}
                    />
                  )}
                />
              </FormRow>
            </>
          ),
          summary: (
            <FormSummary
              items={[
                {
                  label: t('scope.label'),
                  value:
                    scopeMode === 'ALL'
                      ? t('scope.ALL')
                      : String(values.models.length + values.categories.length)
                },
                { label: t('maxUses'), value: values.maxUses || '—' }
              ]}
            />
          )
        }
      ]}
    />
  )
}
