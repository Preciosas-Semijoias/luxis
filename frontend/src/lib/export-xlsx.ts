import { BRAND, BRAND_NAME } from '@/lib/brand'
export type XlsxCellFormat =
  | 'text'
  | 'number'
  | 'integer'
  | 'currency'
  | 'percent'
  | 'date'
  | 'datetime'

export type XlsxColumn = {
  header: string
  format?: XlsxCellFormat
  width?: number
}

export type XlsxCellValue = string | number | boolean | Date | null | undefined

export type ExportXlsxOptions = {
  fileName: string
  sheetName?: string
  columns: XlsxColumn[]
  rows: XlsxCellValue[][]
}

const NUMBER_FORMATS: Partial<Record<XlsxCellFormat, string>> = {
  number: '#,##0.00',
  integer: '#,##0',
  currency: '"R$" #,##0.00;[Red]-"R$" #,##0.00',
  percent: '0.00%',
  date: 'dd/mm/yyyy',
  datetime: 'dd/mm/yyyy hh:mm'
}

function sanitizeSheetName(name: string) {
  return name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Planilha'
}

function estimateWidth(column: XlsxColumn, rows: XlsxCellValue[][], i: number) {
  if (column.width) return column.width
  const sample = rows.slice(0, 200)
  const longest = sample.reduce((max, row) => {
    const value = row[i]
    const length =
      value instanceof Date ? 12 : value == null ? 0 : String(value).length
    return Math.max(max, length)
  }, column.header.length)
  return Math.min(Math.max(longest + 2, 10), 60)
}

/**
 * Gera e baixa um .xlsx no navegador. O ExcelJS é importado sob demanda para
 * não pesar no bundle inicial das páginas.
 */
export async function exportToXlsx({
  fileName,
  sheetName = 'Dados',
  columns,
  rows
}: ExportXlsxOptions) {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  workbook.creator = BRAND_NAME
  workbook.created = new Date()

  const sheet = workbook.addWorksheet(sanitizeSheetName(sheetName), {
    views: [{ state: 'frozen', ySplit: 1 }]
  })

  sheet.columns = columns.map((column, i) => ({
    header: column.header,
    key: `c${i}`,
    width: estimateWidth(column, rows, i),
    style: column.format ? { numFmt: NUMBER_FORMATS[column.format] } : undefined
  }))

  for (const row of rows) {
    sheet.addRow(row.map((value) => (value === undefined ? null : value)))
  }

  const header = sheet.getRow(1)
  header.height = 22
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: `FF${BRAND.accent.slice(1).toUpperCase()}` }
    }
    cell.alignment = { vertical: 'middle' }
  })

  if (rows.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: rows.length + 1, column: columns.length }
    }
  }

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
