'use client'

import { Document, Page, Text, View } from '@react-pdf/renderer'
import { format, parseISO } from 'date-fns'
import { enUS, ptBR } from 'date-fns/locale'
import { GetOneSaleResponse } from '@/hooks/use-sales'
import { PhoneNumberUtil } from 'google-libphonenumber'
import { PdfBand, PdfFooter, PdfPiecesTable } from '@/components/pdf/pdf-parts'
import styles from '@/components/pdf/styles'
import { PaymentMethod } from '@/lib/api-types'
import { chargedPrice } from '@/lib/group-by-model'

type SaleReceiptPDFLabels = {
  title: string
  saleDate: string
  customer: string
  paymentMethod: string
  totalProducts: string
  item: string
  items: string
  installments: string
  interval: string
  days: string
  products: string
  serialNumber: string
  totalSale: string
  generatedAt: string
  at: string
  renderError: string
  paymentMethods: Record<PaymentMethod, string>
  /** Opcionais: sem eles valem os textos padrão do idioma. */
  receiptNumber?: string
  subtotal?: string
  installmentPlan?: string
  installment?: string
  product?: string
  price?: string
  thanks?: string
  notFiscal?: string
}

const EXTRA = {
  pt: {
    receiptNumber: 'Nº',
    subtotal: 'Subtotal',
    installmentPlan: 'Plano de parcelas',
    installment: 'Parcela',
    product: 'Peça',
    price: 'Valor',
    each: 'cada',
    thanks: 'Obrigada pela preferência!',
    notFiscal: 'Comprovante de venda sem valor fiscal.'
  },
  en: {
    receiptNumber: 'No.',
    subtotal: 'Subtotal',
    installmentPlan: 'Installment plan',
    installment: 'Installment',
    product: 'Item',
    price: 'Price',
    each: 'each',
    thanks: 'Thank you for your purchase!',
    notFiscal: 'Sales receipt with no tax value.'
  }
}

interface SaleReceiptPDFProps {
  sale: GetOneSaleResponse
  phoneUtil: PhoneNumberUtil
  locale: string
  labels: SaleReceiptPDFLabels
}

export function SaleReceiptPDF({
  sale,
  phoneUtil,
  locale,
  labels
}: SaleReceiptPDFProps) {
  const totalAmount =
    typeof sale.totalAmount === 'string'
      ? parseFloat(sale.totalAmount)
      : sale.totalAmount

  const numberInstallments = sale.numberInstallments || 1
  const installmentsInterval = sale.installmentsInterval || 0
  const currentDateLocale = locale === 'en' ? enUS : ptBR
  const currencyFormatter = new Intl.NumberFormat(
    locale === 'en' ? 'en-US' : 'pt-BR',
    {
      style: 'currency',
      currency: 'BRL'
    }
  )

  const t = locale === 'en' ? EXTRA.en : EXTRA.pt
  const label = {
    receiptNumber: labels.receiptNumber ?? t.receiptNumber,
    subtotal: labels.subtotal ?? t.subtotal,
    installmentPlan: labels.installmentPlan ?? t.installmentPlan,
    installment: labels.installment ?? t.installment,
    product: labels.product ?? t.product,
    price: labels.price ?? t.price,
    thanks: labels.thanks ?? t.thanks,
    notFiscal: labels.notFiscal ?? t.notFiscal
  }
  const perInstallment = totalAmount / numberInstallments

  try {
    return (
      <Document
        title={`${labels.title} ${sale.id}`}
        author="Preciosas Semijoias"
      >
        <Page size="A4" style={styles.page}>
          <PdfBand
            title={labels.title}
            meta={[
              `${label.receiptNumber} ${sale.id.slice(0, 8).toUpperCase()}`,
              format(parseISO(sale.saleDate), 'PPP', {
                locale: currentDateLocale
              })
            ]}
          />

          <View style={styles.body}>
            <View style={styles.infoGrid}>
              <View style={styles.infoCard}>
                <Text style={styles.infoLabel}>{labels.customer}</Text>
                <Text style={styles.infoValue}>{sale.customerName}</Text>
                {sale.customerPhone && (
                  <Text style={styles.infoSubValue}>
                    {phoneUtil.formatInOriginalFormat(
                      phoneUtil.parseAndKeepRawInput(sale.customerPhone, 'BR')
                    )}
                  </Text>
                )}
              </View>
              <View style={styles.infoCard}>
                <Text style={styles.infoLabel}>{labels.paymentMethod}</Text>
                <Text style={styles.infoValue}>
                  {labels.paymentMethods[sale.paymentMethod]}
                </Text>
                {numberInstallments > 1 && (
                  <Text style={styles.infoSubValue}>
                    {numberInstallments}x{' '}
                    {currencyFormatter.format(perInstallment)}
                    {installmentsInterval > 0
                      ? ` · ${labels.interval}: ${installmentsInterval} ${labels.days}`
                      : ''}
                  </Text>
                )}
              </View>
            </View>

            <Text style={styles.sectionTitle}>
              {labels.products} ({sale.products.length}{' '}
              {sale.products.length === 1 ? labels.item : labels.items})
            </Text>
            <PdfPiecesTable
              pieces={sale.products.map((p) => ({
                ...p,
                price: chargedPrice(p)
              }))}
              labels={{
                product: label.product,
                tag: labels.serialNumber,
                price: label.price,
                each: t.each
              }}
              currency={(value) => currencyFormatter.format(value)}
            />

            {numberInstallments > 1 && (
              <View wrap={false}>
                <Text style={styles.sectionTitle}>{label.installmentPlan}</Text>
                <View style={styles.table}>
                  {Array.from({ length: numberInstallments }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.installmentRow,
                        i < numberInstallments - 1 ? styles.rowBorder : {}
                      ]}
                    >
                      <Text>
                        {label.installment} {i + 1}/{numberInstallments}
                      </Text>
                      <Text style={styles.productName}>
                        {currencyFormatter.format(perInstallment)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.totals} wrap={false}>
              <View style={styles.totalLine}>
                <Text>
                  {label.subtotal} ({sale.products.length}{' '}
                  {sale.products.length === 1 ? labels.item : labels.items})
                </Text>
                <Text>{currencyFormatter.format(totalAmount)}</Text>
              </View>
              <View style={styles.totalBox}>
                <Text style={styles.totalLabel}>{labels.totalSale}</Text>
                <Text style={styles.totalValue}>
                  {currencyFormatter.format(totalAmount)}
                </Text>
              </View>
            </View>

            <Text style={styles.thanks}>{label.thanks}</Text>
            <Text style={styles.note}>{label.notFiscal}</Text>
          </View>

          <PdfFooter
            id={sale.id}
            generatedAt={labels.generatedAt}
            at={labels.at}
            locale={currentDateLocale}
          />
        </Page>
      </Document>
    )
  } catch (error) {
    console.error('Error rendering PDF:', error)
    return (
      <Document>
        <Page size="A4" style={styles.page}>
          <Text>{labels.renderError}</Text>
        </Page>
      </Document>
    )
  }
}
