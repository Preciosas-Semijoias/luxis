'use client'

import { tagOf } from '@/lib/serial'
import { ModelPiecesList } from '@/components/data-table/model-pieces-list'
import { chargedPrice } from '@/lib/group-by-model'
import { useQueryClient } from '@tanstack/react-query'
import { useConfirmSale, GetOneSaleResponse } from '@/hooks/use-sales'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import {
  CheckCircle2,
  Loader2,
  ShoppingCart,
  User,
  Calendar,
  CreditCard
} from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { enUS, ptBR } from 'date-fns/locale'
import { SaleStatus } from '@/lib/api-types'
import { HTMLProps } from 'react'
import { PhoneNumberUtil } from 'google-libphonenumber'
import { useLocale, useTranslations } from 'next-intl'

interface SaleConfirmationCardProps {
  sale: GetOneSaleResponse | undefined
  phoneUtil: PhoneNumberUtil
}

export function SaleConfirmationCard({
  sale,
  phoneUtil
}: SaleConfirmationCardProps) {
  const locale = useLocale()
  const t = useTranslations('SaleConfirmation')
  const queryClient = useQueryClient()
  const { mutate: confirmSale, isPending: isConfirming } =
    useConfirmSale(queryClient)

  const currentDateLocale = locale === 'en' ? enUS : ptBR
  const currencyFormatter = new Intl.NumberFormat(
    locale === 'en' ? 'en-US' : 'pt-BR',
    {
      style: 'currency',
      currency: 'BRL'
    }
  )

  if (!sale) {
    return (
      <Card className="w-full">
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="text-muted-foreground h-8 w-8 animate-spin" />
        </CardContent>
      </Card>
    )
  }

  const handleConfirmSale = () => {
    confirmSale(sale.id)
  }

  // Extrai dados da venda
  const saleDate = sale.saleDate || new Date().toISOString()
  const customerName = sale.customerName || t('customerNotProvided')
  const customerPhone = sale.customerPhone || ''
  const paymentMethod = sale.paymentMethod || 'CASH'
  const status = sale.status || 'PENDING'
  const totalAmount = sale.totalAmount || 0
  const products = sale.products || []

  const paymentMethodLabels: Record<string, string> = {
    CASH: t('paymentMethods.CASH'),
    PIX: 'PIX',
    DEBIT: t('paymentMethods.DEBIT'),
    CREDIT: t('paymentMethods.CREDIT'),
    EXCHANGE: t('paymentMethods.EXCHANGE')
  }

  const statusMap: Record<
    SaleStatus,
    { label: string; className: HTMLProps<HTMLElement>['className'] }
  > = {
    INSTALLMENTS_OVERDUE: {
      label: t('statuses.INSTALLMENTS_OVERDUE'),
      className: 'bg-badge-3 text-badge-text-3'
    },
    CANCELLED: {
      label: t('statuses.CANCELLED'),
      className: 'bg-badge-6 text-badge-text-6'
    },
    INSTALLMENTS_PAID: {
      label: t('statuses.INSTALLMENTS_PAID'),
      className: 'bg-badge-4 text-badge-text-4'
    },
    PENDING: {
      label: t('statuses.PENDING'),
      className: 'bg-badge-5 text-badge-text-5'
    },
    INSTALLMENTS_PENDING: {
      label: t('statuses.INSTALLMENTS_PENDING'),
      className: 'bg-badge-5 text-badge-text-5'
    },
    CONFIRMED: {
      label: t('statuses.CONFIRMED'),
      className: 'bg-badge-2 text-badge-text-2'
    }
  }

  const info = [
    {
      icon: User,
      label: t('customer'),
      value: customerName,
      extra: customerPhone
        ? phoneUtil.formatInOriginalFormat(
            phoneUtil.parseAndKeepRawInput(customerPhone, 'BR')
          )
        : undefined
    },
    {
      icon: Calendar,
      label: t('saleDate'),
      value: format(parseISO(saleDate), 'PPP', { locale: currentDateLocale })
    },
    {
      icon: CreditCard,
      label: t('paymentMethod'),
      value: paymentMethodLabels[paymentMethod]
    },
    {
      icon: ShoppingCart,
      label: t('totalProducts'),
      value: `${products.length} ${products.length === 1 ? t('item') : t('items')}`
    }
  ]

  return (
    <Card className="w-full gap-0 py-0">
      <CardHeader className="flex flex-row items-start gap-3 border-b p-4 md:p-6">
        <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
          <CheckCircle2 className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <CardTitle className="text-lg leading-tight font-bold md:text-2xl">
            {t('title')}
          </CardTitle>
          <CardDescription>{t('description')}</CardDescription>
          <Badge
            className={cn('mt-1', statusMap[status].className)}
            variant="default"
          >
            {statusMap[status].label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 p-4 md:p-6">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          {info.map(({ icon: Icon, label, value, extra }) => (
            <div key={label} className="flex items-start gap-3">
              <Icon
                className="text-muted-foreground mt-0.5 size-4 shrink-0"
                aria-hidden
              />
              <div className="min-w-0">
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="text-sm font-medium break-words">{value}</dd>
                {extra && (
                  <dd className="text-muted-foreground text-xs">{extra}</dd>
                )}
              </div>
            </div>
          ))}
        </dl>

        {products.length > 0 && (
          <section className="space-y-2" aria-label={t('products')}>
            <h3 className="text-sm font-semibold">{t('products')}</h3>
            <div className="rounded-xl border px-3">
              <ModelPiecesList
                pieces={products.map((product) => ({
                  id: product.id,
                  modelId: product.modelId,
                  modelName: product.modelName || t('productFallback'),
                  serial: tagOf(product.serialNumber) || t('notAvailable'),
                  price: chargedPrice(product)
                }))}
              />
            </div>
          </section>
        )}

        <div className="bg-muted flex items-center justify-between rounded-xl p-4">
          <span className="font-semibold">{t('saleTotal')}</span>
          <span className="tabular text-2xl font-bold">
            {currencyFormatter.format(Number(totalAmount))}
          </span>
        </div>

        {(status === 'INSTALLMENTS_PAID' ||
          status === 'INSTALLMENTS_PENDING') && (
          <div className="rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-950">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-5 shrink-0 text-green-600 dark:text-green-400" />
              <div>
                <p className="text-sm font-semibold text-green-900 dark:text-green-100">
                  {t('confirmedTitle')}
                </p>
                <p className="text-xs text-green-700 dark:text-green-300">
                  {status === 'INSTALLMENTS_PAID'
                    ? t('confirmedPaidDescription')
                    : t('confirmedPendingDescription')}
                </p>
              </div>
            </div>
          </div>
        )}
      </CardContent>

      {status === 'PENDING' && (
        <div className="bg-card/95 sticky bottom-0 z-10 rounded-b-xl border-t p-3 backdrop-blur md:static md:flex md:justify-end md:p-4">
          <Button
            onClick={handleConfirmSale}
            size="lg"
            className="h-11 w-full md:h-9 md:w-auto md:min-w-[200px]"
            disabled={isConfirming}
          >
            {isConfirming ? (
              <>
                <Loader2 className="mr-2 size-5 animate-spin" />
                {t('confirming')}
              </>
            ) : (
              <>
                <CheckCircle2 className="mr-2 size-5" />
                {t('confirmSale')}
              </>
            )}
          </Button>
        </div>
      )}
    </Card>
  )
}
