'use client'

import {
  customerFromSearch,
  isPersonName,
  toPersonName
} from '@/lib/name-rules'
import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Banknote,
  CreditCard,
  Gem,
  QrCode,
  Repeat,
  UserRound,
  UserRoundPlus,
  WalletCards
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/lib/i18n/navigation'
import { useGetAvailableProductsToSell, useCreateSale } from '@/hooks/use-sales'
import {
  useCustomersPage,
  useGetCustomer,
  useCreateCustomer,
  CreateCustomerDto
} from '@/hooks/use-customers'
import { AddCustomerDialog } from '@/components/sales/add-customer-dialog'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/use-auth-store'
import { fieldHints, phonePattern } from '@/lib/form-guidance'
import { formatBrPhone } from '@/lib/format-phone'
import { useFormatters } from '@/lib/use-formatters'
import {
  FormCheckboxCard,
  FormChoiceGroup,
  FormCombobox,
  FormDatePicker,
  FormField,
  FormInput,
  FormRow,
  FormShell,
  type FormShellSection,
  FormSummary,
  ProductPicker,
  SelectedProductsList,
  readValue,
  sumPrices
} from '@/components/form'
import { categoriesToPickerGroups } from '@/components/sales/picker-groups'

export type SaleFormValues = {
  productIds: string[]
  saleDate: string
  paymentMethod: 'CASH' | 'PIX' | 'DEBIT' | 'CREDIT' | 'EXCHANGE'
  numberInstallments: number
  installmentsInterval: number
  customerId: string
}

export type CustomerFormValues = {
  name: string
  phone: string
}

const PAYMENT_METHODS = [
  { value: 'CASH', icon: Banknote },
  { value: 'PIX', icon: QrCode },
  { value: 'DEBIT', icon: WalletCards },
  { value: 'CREDIT', icon: CreditCard },
  { value: 'EXCHANGE', icon: Repeat }
] as const

export function SaleCreateForm() {
  const t = useTranslations('SaleCreateForm')
  const tConfirmation = useTranslations('SaleConfirmation')
  const tCustomer = useTranslations('AddCustomerDialog')
  const tUx = useTranslations('MobileUx')
  const { currency, date } = useFormatters()
  const saleSchema = z
    .object({
      productIds: z
        .array(z.string().uuid())
        .min(1, t('validation.selectAtLeastOneProduct')),
      saleDate: z.string(),
      paymentMethod: z.enum(['CASH', 'PIX', 'DEBIT', 'CREDIT', 'EXCHANGE']),
      numberInstallments: z
        .number({ error: t('validation.installmentsRequired') })
        .int(t('validation.integerNumber'))
        .min(1, t('validation.minimumOne')),
      installmentsInterval: z
        .number({ error: t('validation.intervalRequired') })
        .int(t('validation.integerNumber'))
        .min(0, t('validation.minimumZero')),
      customerId: z.string().uuid({ message: t('validation.selectCustomer') })
    })
    .superRefine((data, ctx) => {
      if (
        (data.paymentMethod === 'CASH' || data.paymentMethod === 'PIX') &&
        data.numberInstallments < 1
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['numberInstallments'],
          message: t('validation.installmentsGreaterThanZero')
        })
      }
      if (
        (data.paymentMethod === 'CASH' || data.paymentMethod === 'PIX') &&
        data.installmentsInterval < 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['installmentsInterval'],
          message: t('validation.validInterval')
        })
      }
    })

  const customerSchema = z.object({
    name: z
      .string()
      .transform(toPersonName)
      .refine(isPersonName, tCustomer('validation.name')),
    phone: z.string().regex(phonePattern, tCustomer('validation.phone'))
  })

  const queryClient = useQueryClient()
  const { data: res, isLoading: isLoadingProducts } =
    useGetAvailableProductsToSell()
  // Clientes sob demanda: as 50 primeiras e a busca no servidor (nome ou telefone).
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerTerm, setCustomerTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setCustomerTerm(customerSearch.trim()), 250)
    return () => clearTimeout(timer)
  }, [customerSearch])
  const { data: customerPage, isLoading: isLoadingCustomers } =
    useCustomersPage({
      page: 1,
      limit: 50,
      sort: 'name:asc',
      ...(customerTerm ? { search: customerTerm } : {})
    })
  const customers = customerPage?.items
  const { mutateAsync: createCustomer } = useCreateCustomer(queryClient)
  const { mutate: createSale, isPending: isSubmitting } =
    useCreateSale(queryClient)
  const [isCashPayment, setIsCashPayment] = useState(true)
  const [showNewCustomerDialog, setShowNewCustomerDialog] = useState(false)
  const { user } = useAuthStore()
  const router = useRouter()

  const form = useForm<SaleFormValues>({
    resolver: zodResolver(saleSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      productIds: [],
      saleDate: new Date().toISOString(),
      paymentMethod: 'CASH',
      numberInstallments: 1,
      installmentsInterval: 0,
      customerId: ''
    }
  })

  const [productIds, customerId, paymentMethod, saleDate] = useWatch({
    control: form.control,
    name: ['productIds', 'customerId', 'paymentMethod', 'saleDate']
  })
  const [numberInstallments, installmentsInterval] = useWatch({
    control: form.control,
    name: ['numberInstallments', 'installmentsInterval']
  })
  const selectedProductIds = productIds ?? []

  function onSubmit(data: SaleFormValues) {
    const payload = { ...data }
    if (
      (payload.paymentMethod === 'CASH' || payload.paymentMethod === 'PIX') &&
      isCashPayment
    ) {
      payload.numberInstallments = 1
      payload.installmentsInterval = 0
    }
    createSale(payload, {
      onSuccess: (response) => {
        const basePath = user?.role === 'ADMIN' ? '/home' : '/my-space'
        router.push(`${basePath}/sales/new/confirmation?saleId=${response.id}`)
      }
    })
  }

  const newCustomerForm = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { name: '', phone: '' }
  })

  const openNewCustomer = (search = '') => {
    newCustomerForm.reset(customerFromSearch(search))
    setShowNewCustomerDialog(true)
  }

  const handleCreateCustomer = async (values: CustomerFormValues) => {
    const dto: CreateCustomerDto = values
    const response = await createCustomer(dto)
    const created = (response as unknown as { data: { id: string } }).data
    form.setValue('customerId', created.id, { shouldValidate: true })
  }

  const groups = useMemo(
    () => categoriesToPickerGroups(res?.data ?? []),
    [res?.data]
  )
  const totalAmount = sumPrices(groups, selectedProductIds)

  // "Nova venda" a partir de um cliente (?customerId=): pré-seleciona se ele
  // existir. Entra como valor inicial, então não conta como alteração.
  const presetCustomerId = useSearchParams().get('customerId')
  // A cliente escolhida (ou a pré-selecionada) vem pelo id: ela pode não estar
  // entre as 50 listadas.
  const { data: chosenCustomer } = useGetCustomer(
    customerId || presetCustomerId || undefined
  )
  const customerOptions = useMemo(() => {
    const toOption = (c: { id: string; name?: unknown; phone?: unknown }) => {
      const phone = readValue(c.phone)
      return {
        value: c.id,
        label: readValue(c.name),
        description: phone ? formatBrPhone(phone) : undefined,
        keywords: phone ? [phone] : undefined
      }
    }
    const options = (customers ?? []).map(toOption)
    if (chosenCustomer && !options.some((o) => o.value === chosenCustomer.id)) {
      options.unshift(toOption(chosenCustomer))
    }
    return options
  }, [customers, chosenCustomer])

  useEffect(() => {
    if (!presetCustomerId || form.getValues('customerId')) return
    if (chosenCustomer?.id === presetCustomerId) {
      form.resetField('customerId', { defaultValue: presetCustomerId })
    }
  }, [presetCustomerId, chosenCustomer, form])

  const selectedCustomer = customerOptions.find((c) => c.value === customerId)
  const isCashLike = paymentMethod === 'CASH' || paymentMethod === 'PIX'
  const showInstallments = isCashLike && !isCashPayment
  const paymentLabel = paymentMethod
    ? tConfirmation(`paymentMethods.${paymentMethod}`)
    : ''

  const sections: FormShellSection<SaleFormValues>[] = [
    {
      id: 'customer',
      title: t('sections.customer'),
      description: t('sections.customerHint'),
      icon: UserRound,
      fields: ['customerId', 'saleDate'],
      content: (
        <FormRow>
          <FormField
            control={form.control}
            name="customerId"
            label={t('customer')}
            required
            labelAction={
              <Button
                type="button"
                variant="link"
                size="xs"
                className="h-auto px-0 max-md:min-h-11"
                onClick={() => openNewCustomer()}
              >
                <UserRoundPlus data-icon="inline-start" />
                {t('newCustomer')}
              </Button>
            }
            render={({ field }) => (
              <FormCombobox
                {...field}
                icon={UserRound}
                options={customerOptions}
                loading={isLoadingCustomers}
                onSearchChange={setCustomerSearch}
                placeholder={t('selectCustomer')}
                searchPlaceholder={t('searchCustomer')}
                emptyText={t('noCustomersFound')}
                createAction={{
                  label: t('createNewCustomer'),
                  onSelect: openNewCustomer
                }}
              />
            )}
          />
          <FormField
            control={form.control}
            name="saleDate"
            label={t('saleDate')}
            required
            render={({ field }) => (
              <FormDatePicker {...field} placeholder={t('selectDate')} />
            )}
          />
        </FormRow>
      ),
      summary: (
        <FormSummary
          items={[
            { label: t('customer'), value: selectedCustomer?.label },
            { label: t('saleDate'), value: date(saleDate) }
          ]}
        />
      )
    },
    {
      id: 'products',
      title: t('sections.products'),
      stepLabel: t('sections.productsShort'),
      description: t('sections.productsHint'),
      icon: Gem,
      fields: ['productIds'],
      content: (
        <FormField
          control={form.control}
          name="productIds"
          label={t('products')}
          required
          render={({ field }) => (
            <ProductPicker
              {...field}
              onChange={(ids) =>
                form.setValue('productIds', ids, {
                  shouldValidate: true,
                  shouldDirty: true
                })
              }
              groups={groups}
              loading={isLoadingProducts}
              title={t('pickerTitle')}
              description={t('pickerDescription')}
            />
          )}
        />
      ),
      summary: (
        <SelectedProductsList groups={groups} value={selectedProductIds} />
      )
    },
    {
      id: 'payment',
      title: t('sections.payment'),
      stepLabel: t('sections.paymentShort'),
      icon: CreditCard,
      fields: ['paymentMethod', 'numberInstallments', 'installmentsInterval'],
      content: (
        <>
          <FormField
            control={form.control}
            name="paymentMethod"
            label={t('paymentMethod')}
            required
            render={({ field }) => (
              <FormChoiceGroup
                value={field.value}
                onChange={field.onChange}
                ref={field.ref}
                options={PAYMENT_METHODS.map((pm) => ({
                  value: pm.value,
                  icon: pm.icon,
                  label: tConfirmation(`paymentMethods.${pm.value}`)
                }))}
              />
            )}
          />
          {isCashLike && (
            <FormCheckboxCard
              checked={isCashPayment}
              onCheckedChange={setIsCashPayment}
              label={t('cashPayment')}
              description={t('cashPaymentHint')}
            />
          )}
          {showInstallments && (
            <FormRow>
              <FormField
                control={form.control}
                name="numberInstallments"
                label={t('numberInstallments')}
                hint={fieldHints.installments}
                required
                render={({ field }) => (
                  <FormInput
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    placeholder={t('installmentsPlaceholder')}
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
                label={t('installmentsInterval')}
                hint={fieldHints.installmentInterval}
                required
                render={({ field }) => (
                  <FormInput
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    placeholder={t('intervalPlaceholder')}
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
      ),
      summary: (
        <FormSummary
          items={[
            { label: t('paymentMethod'), value: paymentLabel },
            {
              label: t('installmentsSummary'),
              value: showInstallments
                ? t('installmentsValue', {
                    count: numberInstallments ?? 1,
                    days: installmentsInterval ?? 0
                  })
                : t('cashPayment')
            }
          ]}
        />
      )
    }
  ]

  const footerSummary =
    selectedProductIds.length > 0 ? (
      <span className="flex w-full items-center justify-between gap-3">
        <span>{t('footerCount', { count: selectedProductIds.length })}</span>
        <span className="text-foreground tabular font-semibold">
          {currency(totalAmount)}
        </span>
      </span>
    ) : undefined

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
        cancelLabel={t('cancel')}
        isSubmitting={isSubmitting}
        onClose={() => router.back()}
        footerSummary={footerSummary}
      />

      <AddCustomerDialog
        showNewCustomerDialog={showNewCustomerDialog}
        setShowNewCustomerDialog={setShowNewCustomerDialog}
        newCustomerForm={newCustomerForm}
        onCreate={handleCreateCustomer}
      />
    </>
  )
}
