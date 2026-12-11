'use client'

import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Banknote,
  CreditCard,
  Gem,
  Minus,
  Plus,
  QrCode,
  Repeat,
  Tag,
  WalletCards
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type {
  ConfirmOrderDto,
  OrderConfirmationLineDto,
  OrderDetailDto
} from '@/api/model'
import {
  FormCheckboxCard,
  FormChoiceGroup,
  FormDatePicker,
  FormField,
  FormInput,
  FormTextarea,
  FormRow,
  FormShell,
  type FormShellSection,
  type PickerGroup,
  ProductPicker
} from '@/components/form'
import { OrderItemPromo } from '@/components/orders/order-item-promo'
import { OrderPriceDiff } from '@/components/orders/order-price-diff'
import { categoriesToPickerGroups } from '@/components/sales/picker-groups'
import { Button } from '@/components/ui/button'
import {
  useConfirmOrder,
  useOrderConfirmationPreview
} from '@/hooks/use-orders'
import { useGetAvailableProductsToSell } from '@/hooks/use-sales'
import { fieldHints } from '@/lib/form-guidance'
import { scaleRuleDiscounts } from '@/lib/orders'
import { useFormatters } from '@/lib/use-formatters'

const PAYMENT_METHODS = [
  { value: 'CASH', icon: Banknote },
  { value: 'PIX', icon: QrCode },
  { value: 'DEBIT', icon: WalletCards },
  { value: 'CREDIT', icon: CreditCard },
  { value: 'EXCHANGE', icon: Repeat }
] as const

const MIN_REASON = 5

type ConfirmValues = {
  /** Unidades retiradas por item. */
  retired: Record<string, number>
  /** Peças escolhidas por item. */
  pieces: Record<string, string[]>
  keepOrderPrice: boolean
  keepPriceReason: string
  saleDate: string
  paymentMethod: (typeof PAYMENT_METHODS)[number]['value']
  numberInstallments: number
  installmentsInterval: number
}

/**
 * Confirmação do pedido (admin e revendedora): escolhe as peças de cada item,
 * retira o que não há, vê a diferença de preço e cria a venda. A administração
 * pode manter o preço do pedido (com motivo).
 */
export function ConfirmOrderDialog({
  order,
  isAdmin,
  open,
  onClose
}: {
  order: OrderDetailDto
  isAdmin: boolean
  open: boolean
  onClose: () => void
}) {
  const t = useTranslations('ConfirmOrder')
  const tSale = useTranslations('SaleCreateForm')
  const tPay = useTranslations('SaleConfirmation')
  const tUx = useTranslations('MobileUx')
  const f = useFormatters()
  const preview = useOrderConfirmationPreview(order.id, open)
  const { data: available, isLoading: isLoadingStock } =
    useGetAvailableProductsToSell(open)
  const confirm = useConfirmOrder()
  const [serverError, setServerError] = useState<string | null>(null)
  const [isCash, setIsCash] = useState(true)

  const schema = useMemo(
    () =>
      z
        .object({
          retired: z.record(z.string(), z.number()),
          pieces: z.record(z.string(), z.array(z.string())),
          keepOrderPrice: z.boolean(),
          keepPriceReason: z.string(),
          saleDate: z.string(),
          paymentMethod: z.enum(['CASH', 'PIX', 'DEBIT', 'CREDIT', 'EXCHANGE']),
          numberInstallments: z
            .number({ error: t('validation.installments') })
            .int(t('validation.installments'))
            .min(1, t('validation.installments')),
          installmentsInterval: z
            .number({ error: t('validation.interval') })
            .int(t('validation.interval'))
            .min(0, t('validation.interval'))
        })
        .superRefine((data, ctx) => {
          let total = 0
          for (const item of order.items) {
            const expected = item.quantity - (data.retired[item.id] ?? 0)
            const chosen = data.pieces[item.id]?.length ?? 0
            total += expected
            if (chosen !== expected) {
              ctx.addIssue({
                code: 'custom',
                path: ['pieces', item.id],
                message: t('validation.piecesCount', {
                  expected,
                  count: chosen
                })
              })
            }
          }
          if (total === 0) {
            ctx.addIssue({
              code: 'custom',
              path: ['retired'],
              message: t('validation.nothingLeft')
            })
          }
          if (
            data.keepOrderPrice &&
            data.keepPriceReason.trim().length < MIN_REASON
          ) {
            ctx.addIssue({
              code: 'custom',
              path: ['keepPriceReason'],
              message: t('validation.reason')
            })
          }
        }),
    [order.items, t]
  )

  const form = useForm<ConfirmValues>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      retired: Object.fromEntries(order.items.map((i) => [i.id, 0])),
      pieces: Object.fromEntries(order.items.map((i) => [i.id, []])),
      keepOrderPrice: false,
      keepPriceReason: '',
      saleDate: new Date().toISOString(),
      paymentMethod: 'CASH',
      numberInstallments: 1,
      installmentsInterval: 0
    }
  })

  // Reabrir começa do zero.
  useEffect(() => {
    if (open) {
      setServerError(null)
      setIsCash(true)
    }
  }, [open])

  const [retired, pieces, keepOrderPrice, paymentMethod] = useWatch({
    control: form.control,
    name: ['retired', 'pieces', 'keepOrderPrice', 'paymentMethod']
  })

  const stock = useMemo(
    () => categoriesToPickerGroups(available?.data ?? []),
    [available?.data]
  )
  const lines = useMemo(() => {
    const map = new Map<string, OrderConfirmationLineDto>()
    for (const line of preview.data?.lines ?? []) map.set(line.itemId, line)
    return map
  }, [preview.data])

  // Pedido migrado nunca tem diferença: a venda usa sempre o preço atual.
  const showDiff = !order.migrated
  const usesOrderPrice = isAdmin && keepOrderPrice && !order.migrated
  const unitPrice = (itemId: string, fallback: string) => {
    const line = lines.get(itemId)
    if (!line) return Number(fallback)
    return Number(usesOrderPrice ? line.orderUnitPrice : line.currentUnitPrice)
  }

  const neededOf = (itemId: string, quantity: number) =>
    quantity - (retired?.[itemId] ?? 0)
  const totalPieces = order.items.reduce(
    (sum, i) => sum + neededOf(i.id, i.quantity),
    0
  )
  // Desconto das regras da linha: o do pedido quando mantém o preço, o
  // recalculado da prévia senão; retirar unidades tira a parte proporcional
  // (como a confirmação, que escala o desconto pela parte mantida).
  const lineDiscountCents = (itemId: string, quantity: number) => {
    const line = lines.get(itemId)
    if (!line || quantity <= 0) return 0
    const cents = Math.round(
      Number(usesOrderPrice ? line.orderDiscount : line.discount) * 100
    )
    const kept = neededOf(itemId, quantity)
    return Math.round((cents * kept) / quantity)
  }
  // Regras mostradas no bloco "com desconto": as gravadas no pedido quando mantém
  // o preço (a confirmação não recalcula), as recalculadas da prévia senão; em
  // ambos os casos escaladas pelas retiradas, como o total do rodapé.
  const shownRules = usesOrderPrice
    ? order.appliedRules
    : (preview.data?.appliedRules ?? [])
  const fullDiscountCents = order.items.reduce((sum, i) => {
    const line = lines.get(i.id)
    return (
      sum +
      (line
        ? Math.round(
            Number(usesOrderPrice ? line.orderDiscount : line.discount) * 100
          )
        : 0)
    )
  }, 0)
  const keptDiscountCents = order.items.reduce(
    (sum, i) => sum + lineDiscountCents(i.id, i.quantity),
    0
  )
  const shownRuleCents = scaleRuleDiscounts(
    shownRules,
    fullDiscountCents,
    keptDiscountCents
  )
  const totalAmount =
    order.items.reduce(
      (sum, i) =>
        sum +
        Math.round(
          neededOf(i.id, i.quantity) * unitPrice(i.id, i.unitPrice) * 100
        ) -
        lineDiscountCents(i.id, i.quantity),
      0
    ) / 100

  function setRetired(itemId: string, quantity: number, value: number) {
    const next = Math.min(Math.max(value, 0), quantity)
    form.setValue(`retired.${itemId}`, next, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted
    })
    // Retirar tira peças já escolhidas que passam do que o item pede.
    const chosen = form.getValues(`pieces.${itemId}`) ?? []
    if (chosen.length > quantity - next) {
      form.setValue(`pieces.${itemId}`, chosen.slice(0, quantity - next), {
        shouldDirty: true
      })
    }
  }

  function groupFor(itemId: string, modelId: string): PickerGroup[] {
    const group = stock.find((g) => g.id === modelId)
    if (!group) return []
    // Peça escolhida em outro item do mesmo modelo não pode repetir.
    const others = new Set(
      Object.entries(pieces ?? {})
        .filter(([id]) => id !== itemId)
        .flatMap(([, ids]) => ids)
    )
    return [{ ...group, items: group.items.filter((i) => !others.has(i.id)) }]
  }

  function onSubmit(values: ConfirmValues) {
    setServerError(null)
    const cashLike =
      values.paymentMethod === 'CASH' || values.paymentMethod === 'PIX'
    const keep = isAdmin && values.keepOrderPrice
    const data: ConfirmOrderDto = {
      retired: order.items
        .filter((i) => (values.retired[i.id] ?? 0) > 0)
        .map((i) => ({ itemId: i.id, quantity: values.retired[i.id] })),
      pieces: order.items
        .filter((i) => (values.pieces[i.id]?.length ?? 0) > 0)
        .map((i) => ({ itemId: i.id, productIds: values.pieces[i.id] })),
      priceMode: keep ? 'KEEP_ORDER' : 'CURRENT',
      ...(keep ? { keepPriceReason: values.keepPriceReason.trim() } : {}),
      saleDate: values.saleDate,
      paymentMethod: values.paymentMethod,
      numberInstallments: cashLike && isCash ? 1 : values.numberInstallments,
      installmentsInterval: cashLike && isCash ? 0 : values.installmentsInterval
    }
    confirm.mutate(
      { id: order.id, data },
      {
        onSuccess: () => onClose(),
        onError: (error) => setServerError(error.message || t('error'))
      }
    )
  }

  const isCashLike = paymentMethod === 'CASH' || paymentMethod === 'PIX'
  const piecesErrors = form.formState.errors.pieces as
    | Record<string, { message?: string }>
    | undefined
  const nothingLeft = totalPieces === 0
  const previewBlocking = preview.isLoading || preview.isError

  const itemsSection: FormShellSection<ConfirmValues> = {
    id: 'items',
    title: t('sections.items'),
    stepLabel: t('sections.itemsShort'),
    icon: Gem,
    fields: ['pieces', 'retired'],
    content: (
      <div className="flex flex-col gap-4">
        {preview.isLoading && (
          <p role="status" className="text-muted-foreground text-sm">
            {t('previewLoading')}
          </p>
        )}
        {preview.isError && (
          <div role="alert" className="flex items-center gap-3 text-sm">
            <span className="text-destructive">{t('previewError')}</span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void preview.refetch()}
            >
              {t('previewRetry')}
            </Button>
          </div>
        )}
        {shownRules.length > 0 && (
          <div
            data-testid="rules-applied"
            className="border-border rounded-xl border p-3"
          >
            <p className="text-sm font-medium">{t('rules.appliedTitle')}</p>
            <ul className="mt-1 space-y-1">
              {shownRules.map((rule, index) => (
                <li
                  key={`${rule.code ?? 'auto'}-${index}`}
                  className="flex items-baseline justify-between gap-3 text-sm"
                >
                  <span className="min-w-0 break-words">
                    {rule.name}
                    {rule.code && (
                      <span className="text-muted-foreground ml-1.5 font-mono text-xs">
                        {rule.code}
                      </span>
                    )}
                  </span>
                  <span className="tabular shrink-0 font-medium">
                    {t('rules.discount', {
                      value: f.currency(shownRuleCents[index] / 100)
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!usesOrderPrice && (preview.data?.ruleLost.length ?? 0) > 0 && (
          <div
            data-testid="rules-lost"
            role="alert"
            className="text-warning-foreground rounded-xl border border-amber-500/40 bg-amber-500/10 p-3"
          >
            <p className="text-sm font-medium">{t('rules.lostTitle')}</p>
            <ul className="mt-1 space-y-1 text-sm">
              {preview.data?.ruleLost.map((rule, index) => (
                <li key={`${rule.code ?? 'auto'}-${index}`}>
                  <span className="font-medium">{rule.name}</span>
                  {rule.code && (
                    <span className="ml-1.5 font-mono text-xs">
                      {rule.code}
                    </span>
                  )}
                  {': '}
                  {t(`rules.lost.${rule.kind}`)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {order.items.map((item) => {
          const needed = neededOf(item.id, item.quantity)
          const chosen = pieces?.[item.id] ?? []
          const line = lines.get(item.id)
          const error = piecesErrors?.[item.id]?.message
          return (
            <div
              key={item.id}
              data-testid={`confirm-item-${item.id}`}
              className="border-border flex flex-col gap-3 rounded-xl border p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <p className="text-muted-foreground tabular text-xs">
                    {t('unit', {
                      count: item.quantity,
                      price: f.currency(item.unitPrice)
                    })}
                  </p>
                  <OrderItemPromo item={item} items={order.items} />
                </div>
                <p
                  data-testid={`needed-${item.id}`}
                  className="text-muted-foreground tabular shrink-0 text-xs"
                >
                  {t('pieces', { chosen: chosen.length, needed })}
                </p>
              </div>
              {showDiff && line && <OrderPriceDiff line={line} />}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">{t('retire')}</span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label={t('retireLess', { name: item.name })}
                    disabled={(retired?.[item.id] ?? 0) <= 0}
                    onClick={() =>
                      setRetired(
                        item.id,
                        item.quantity,
                        (retired?.[item.id] ?? 0) - 1
                      )
                    }
                  >
                    <Minus />
                  </Button>
                  <span
                    data-testid={`retired-${item.id}`}
                    className="tabular w-6 text-center text-sm font-medium"
                  >
                    {retired?.[item.id] ?? 0}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label={t('retireMore', { name: item.name })}
                    disabled={(retired?.[item.id] ?? 0) >= item.quantity}
                    onClick={() =>
                      setRetired(
                        item.id,
                        item.quantity,
                        (retired?.[item.id] ?? 0) + 1
                      )
                    }
                  >
                    <Plus />
                  </Button>
                </div>
              </div>
              {needed > 0 && (
                <ProductPicker
                  value={chosen}
                  onChange={(ids) =>
                    form.setValue(`pieces.${item.id}`, ids, {
                      shouldDirty: true,
                      shouldValidate: form.formState.isSubmitted
                    })
                  }
                  groups={groupFor(item.id, item.productModelId)}
                  loading={isLoadingStock}
                  showPrices={false}
                  title={t('pickerTitle', { name: item.name })}
                  description={t('pickerDescription')}
                  emptyText={t('noStock')}
                  aria-invalid={!!error}
                />
              )}
              {error && (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              )}
            </div>
          )
        })}
        {nothingLeft && (
          <p
            role="alert"
            className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border px-3 py-2 text-sm"
          >
            {t('nothingLeft')}
          </p>
        )}
      </div>
    )
  }

  const paymentSection: FormShellSection<ConfirmValues> = {
    id: 'payment',
    title: t('sections.payment'),
    stepLabel: t('sections.paymentShort'),
    icon: CreditCard,
    fields: [
      'saleDate',
      'paymentMethod',
      'numberInstallments',
      'installmentsInterval'
    ],
    content: (
      <>
        <FormField
          control={form.control}
          name="saleDate"
          label={tSale('saleDate')}
          required
          render={({ field }) => (
            <FormDatePicker {...field} placeholder={tSale('selectDate')} />
          )}
        />
        <FormField
          control={form.control}
          name="paymentMethod"
          label={tSale('paymentMethod')}
          required
          render={({ field }) => (
            <FormChoiceGroup
              value={field.value}
              onChange={field.onChange}
              ref={field.ref}
              options={PAYMENT_METHODS.map((pm) => ({
                value: pm.value,
                icon: pm.icon,
                label: tPay(`paymentMethods.${pm.value}`)
              }))}
            />
          )}
        />
        {isCashLike && (
          <FormCheckboxCard
            checked={isCash}
            onCheckedChange={setIsCash}
            label={tSale('cashPayment')}
            description={tSale('cashPaymentHint')}
          />
        )}
        {(!isCashLike || !isCash) && (
          <FormRow>
            <FormField
              control={form.control}
              name="numberInstallments"
              label={tSale('numberInstallments')}
              hint={fieldHints.installments}
              required
              render={({ field }) => (
                <FormInput
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  placeholder={tSale('installmentsPlaceholder')}
                  suffix={tUx('installmentsUnit')}
                  name={field.name}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={field.value?.toString() ?? ''}
                  onChange={(e) => field.onChange(Number(e.target.value))}
                />
              )}
            />
            <FormField
              control={form.control}
              name="installmentsInterval"
              label={tSale('installmentsInterval')}
              hint={fieldHints.installmentInterval}
              required
              render={({ field }) => (
                <FormInput
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  placeholder={tSale('intervalPlaceholder')}
                  suffix={tUx('daysUnit')}
                  name={field.name}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={field.value?.toString() ?? ''}
                  onChange={(e) => field.onChange(Number(e.target.value))}
                />
              )}
            />
          </FormRow>
        )}
      </>
    )
  }

  const priceSection: FormShellSection<ConfirmValues> = {
    id: 'price',
    title: t('sections.price'),
    stepLabel: t('sections.priceShort'),
    icon: Tag,
    fields: ['keepPriceReason'],
    hidden: !isAdmin || order.migrated,
    content: (
      <>
        <FormCheckboxCard
          checked={keepOrderPrice}
          onCheckedChange={(checked) =>
            form.setValue('keepOrderPrice', checked, { shouldDirty: true })
          }
          label={t('keepPrice')}
          description={t('keepPriceHint')}
        />
        {keepOrderPrice && (
          <FormField
            control={form.control}
            name="keepPriceReason"
            label={t('keepPriceReason')}
            required
            render={({ field }) => (
              <FormTextarea
                {...field}
                maxLength={500}
                rows={2}
                placeholder={t('keepPriceReasonPlaceholder')}
              />
            )}
          />
        )}
      </>
    )
  }

  return (
    <FormShell
      variant="dialog"
      size="lg"
      mobilePresentation="fullscreen"
      open={open}
      onClose={onClose}
      form={form}
      onSubmit={onSubmit}
      title={t('title', { code: order.code })}
      description={t('description')}
      submitLabel={t('submit')}
      cancelLabel={t('cancel')}
      isSubmitting={confirm.isPending}
      submitDisabled={nothingLeft || previewBlocking}
      error={serverError}
      footerSummary={t('totalLabel', {
        count: totalPieces,
        total: f.currency(totalAmount)
      })}
      sections={[itemsSection, paymentSection, priceSection]}
    />
  )
}
