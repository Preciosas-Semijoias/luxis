import { Document, Page, Text, View } from '@react-pdf/renderer'
import { format, parseISO } from 'date-fns'
import { enUS, ptBR } from 'date-fns/locale'
import { PdfBand, PdfFooter, PdfPiecesTable } from '@/components/pdf/pdf-parts'
import styles from '@/components/pdf/styles'
import type { GetOneShipmentResponse } from '@/hooks/use-shipments'

export type ShipmentPdfLabels = {
  title: string
  number: string
  reseller: string
  status: string
  statusValue: string
  statusDescription: string
  /** Já com a quantidade ("4 peças"). */
  pieceCount: string
  products: string
  piece: string
  tag: string
  price: string
  each: string
  total: string
  note: string
  generatedAt: string
  at: string
}

export const shipmentCode = (id: string) => id.slice(0, 8).toUpperCase()

/** Romaneio em A4, para a administradora enviar ou a revendedora guardar. */
export function ShipmentPDF({
  shipment,
  locale,
  labels
}: {
  shipment: GetOneShipmentResponse
  locale: string
  labels: ShipmentPdfLabels
}) {
  const dateLocale = locale === 'en' ? enUS : ptBR
  const formatter = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', {
    style: 'currency',
    currency: 'BRL'
  })
  const currency = (value: number) => formatter.format(value)
  const pieces = shipment.products.map((product) => ({
    id: product.id,
    modelId: product.modelId,
    modelName: product.modelName.value,
    serialNumber: product.serialNumber.value,
    price: Number(product.salePrice.value) || 0
  }))
  const code = shipmentCode(shipment.id)

  return (
    <Document title={`${labels.title} ${code}`} author="Preciosas Semijoias">
      <Page size="A4" style={styles.page}>
        <PdfBand
          title={labels.title}
          meta={[
            `${labels.number} ${code}`,
            format(parseISO(shipment.createdAt), 'PPP', { locale: dateLocale })
          ]}
        />
        <View style={styles.body}>
          <View style={styles.infoGrid}>
            <View style={styles.infoCard}>
              <Text style={styles.infoLabel}>{labels.reseller}</Text>
              <Text style={styles.infoValue}>{shipment.resellerName}</Text>
            </View>
            <View style={styles.infoCard}>
              <Text style={styles.infoLabel}>{labels.status}</Text>
              <Text style={styles.infoValue}>{labels.statusValue}</Text>
              <Text style={styles.infoSubValue}>
                {labels.statusDescription}
              </Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>
            {`${labels.products} (${labels.pieceCount})`}
          </Text>
          <PdfPiecesTable
            pieces={pieces}
            labels={{
              product: labels.piece,
              tag: labels.tag,
              price: labels.price,
              each: labels.each
            }}
            currency={currency}
          />

          <View style={styles.totals} wrap={false}>
            <View style={styles.totalBox}>
              <Text style={styles.totalLabel}>{labels.total}</Text>
              <Text style={styles.totalValue}>
                {currency(pieces.reduce((sum, p) => sum + p.price, 0))}
              </Text>
            </View>
          </View>
          <Text style={[styles.note, { marginTop: 24 }]}>{labels.note}</Text>
        </View>
        <PdfFooter
          id={shipment.id}
          generatedAt={labels.generatedAt}
          at={labels.at}
          locale={dateLocale}
        />
      </Page>
    </Document>
  )
}
