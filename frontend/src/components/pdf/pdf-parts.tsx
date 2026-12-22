import { Text, View } from '@react-pdf/renderer'
import { format } from 'date-fns'
import type { Locale } from 'date-fns'
import styles from '@/components/pdf/styles'
import { BRAND_NAME } from '@/lib/brand'
import { groupByModel, uniformPrice } from '@/lib/group-by-model'
import { tagOf } from '@/lib/serial'

/** Faixa do topo, repetida em cada página: marca, título e dados do documento. */
export function PdfBand({ title, meta }: { title: string; meta: string[] }) {
  return (
    <View style={styles.band} fixed>
      <Text style={styles.brand}>{BRAND_NAME}</Text>
      <View style={styles.bandRight}>
        <Text style={styles.bandTitle}>{title}</Text>
        {meta.map((line) => (
          <Text key={line} style={styles.bandMeta}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  )
}

export function PdfFooter({
  id,
  generatedAt,
  at,
  locale
}: {
  id: string
  generatedAt: string
  at: string
  locale: Locale
}) {
  const now = new Date()
  return (
    <View style={styles.footer} fixed>
      <Text style={styles.footerText}>
        {generatedAt} {format(now, 'P', { locale })} {at}{' '}
        {format(now, 'HH:mm', { locale })}
      </Text>
      <Text style={styles.footerText}>{`${BRAND_NAME} · ID ${id}`}</Text>
    </View>
  )
}

export type PdfPiece = {
  id: string
  modelId?: string | null
  modelName: string
  serialNumber: string
  price: number
}

/** Peças, uma linha por modelo; com preços diferentes, uma linha por peça. */
export function PdfPiecesTable({
  pieces,
  labels,
  currency
}: {
  pieces: PdfPiece[]
  labels: { product: string; tag: string; price: string; each: string }
  currency: (value: number) => string
}) {
  const groups = groupByModel(pieces)
  return (
    <View style={styles.table}>
      <View style={styles.tableHead}>
        <Text style={[styles.th, styles.colIndex]}>#</Text>
        <Text style={[styles.th, styles.colName]}>{labels.product}</Text>
        <Text style={[styles.th, styles.colSerial]}>{labels.tag}</Text>
        <Text style={[styles.th, styles.colPrice]}>{labels.price}</Text>
      </View>
      {groups.map(({ key, items }, index) => {
        const [first] = items
        const many = items.length > 1
        const each = uniformPrice(items)
        const border = index < groups.length - 1 ? styles.rowBorder : {}
        return (
          <View key={key} style={border}>
            {/* Lista longa de tags pode quebrar de página. */}
            <View style={styles.row} wrap={items.length > 20}>
              <Text style={styles.colIndex}>{index + 1}</Text>
              <View style={styles.colName}>
                <Text style={styles.productName}>
                  {many
                    ? `${first.modelName} ×${items.length}`
                    : first.modelName}
                </Text>
                {many && each !== null && (
                  <Text style={styles.infoSubValue}>
                    {`${currency(each)} ${labels.each}`}
                  </Text>
                )}
              </View>
              <Text style={styles.colSerial}>
                {each !== null
                  ? items.map((i) => tagOf(i.serialNumber)).join(', ')
                  : ''}
              </Text>
              <Text style={styles.colPrice}>
                {currency(items.reduce((sum, i) => sum + i.price, 0))}
              </Text>
            </View>
            {each === null &&
              items.map((item) => (
                <View key={item.id} style={styles.pieceRow} wrap={false}>
                  <Text style={styles.colIndex} />
                  <Text style={styles.colName} />
                  <Text style={styles.colSerial}>
                    {tagOf(item.serialNumber)}
                  </Text>
                  <Text style={styles.piecePrice}>{currency(item.price)}</Text>
                </View>
              ))}
          </View>
        )
      })}
    </View>
  )
}
