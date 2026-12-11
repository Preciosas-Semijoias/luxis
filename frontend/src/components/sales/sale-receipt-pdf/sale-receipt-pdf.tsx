'use client'

import { Document, Page, Text, View } from '@react-pdf/renderer'
import { format } from 'date-fns'
import { enUS, ptBR } from 'date-fns/locale'
import { GetOneSaleResponse } from '@/hooks/use-sales'
import { PhoneNumberUtil } from 'google-libphonenumber'
import styles from '@/components/sales/sale-receipt-pdf/styles'
import { PaymentMethod } from '@/lib/api-types'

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
          <View style={styles.band} fixed>
            <Text style={styles.brand}>PRECIOSAS</Text>
            <View style={styles.bandRight}>
              <Text style={styles.bandTitle}>{labels.title}</Text>
              <Text style={styles.bandMeta}>
                {label.receiptNumber} {sale.id.slice(0, 8).toUpperCase()}
              </Text>
              <Text style={styles.bandMeta}>
                {format(new Date(sale.saleDate), 'PPP', {
                  locale: currentDateLocale
                })}
              </Text>
            </View>
          </View>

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
            <View style={styles.table}>
              <View style={styles.tableHead}>
                <Text style={[styles.th, styles.colIndex]}>#</Text>
                <Text style={[styles.th, styles.colName]}>{label.product}</Text>
                <Text style={[styles.th, styles.colSerial]}>
                  {labels.serialNumber}
                </Text>
                <Text style={[styles.th, styles.colPrice]}>{label.price}</Text>
              </View>
              {sale.products.map((product, index) => {
                const salePrice =
                  typeof product.salePrice === 'string'
                    ? parseFloat(product.salePrice)
                    : product.salePrice
                const isLast = index === sale.products.length - 1
                return (
                  <View
                    key={index}
                    wrap={false}
                    style={isLast ? styles.row : [styles.row, styles.rowBorder]}
                  >
                    <Text style={styles.colIndex}>{index + 1}</Text>
                    <Text style={[styles.productName, styles.colName]}>
                      {product.modelName}
                    </Text>
                    <Text style={styles.colSerial}>{product.serialNumber}</Text>
                    <Text style={styles.colPrice}>
                      {currencyFormatter.format(salePrice)}
                    </Text>
                  </View>
                )
              })}
            </View>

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

          <View style={styles.footer} fixed>
            <Text style={styles.footerText}>
              {labels.generatedAt}{' '}
              {format(new Date(), 'P', { locale: currentDateLocale })}{' '}
              {labels.at}{' '}
              {format(new Date(), 'HH:mm', { locale: currentDateLocale })}
            </Text>
            <Text style={styles.footerText}>
              Preciosas Semijoias · ID {sale.id}
            </Text>
          </View>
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
