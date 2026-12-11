/*
 * Derivações puras dos KPIs das telas de listagem. Tudo aqui recebe os dados
 * que a tela já carrega (listas da API) e devolve números prontos para os
 * cards. Sem React e sem formatação: fácil de testar.
 */

export type KpiTrend = 'up' | 'down' | 'neutral'

/** Lê valor monetário/numérico que pode vir cru ("12.50") ou como `{ value }`. */
export function amount(value: unknown): number {
  const raw =
    value && typeof value === 'object' && 'value' in value
      ? (value as { value: unknown }).value
      : value
  const n = Number(raw)
  return Number.isFinite(n) ? n : 0
}

/** Texto que pode vir cru ou como `{ value }` (value objects do backend). */
export function text(value: unknown): string {
  if (value && typeof value === 'object' && 'value' in value) {
    return String((value as { value: unknown }).value ?? '')
  }
  return value == null ? '' : String(value)
}

/**
 * Data da API: "yyyy-MM-dd" (só o dia) é lido no fuso local, para não cair no
 * dia anterior no Brasil; ISO completo segue como veio.
 */
export function toDate(value: string | Date): Date {
  if (value instanceof Date) return value
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  return new Date(value)
}

export type Window = { start: Date; end: Date }

/**
 * Mês corrente até agora e o mesmo trecho do mês anterior (dia 1 até o mesmo
 * dia/hora), para comparar sem favorecer o mês fechado.
 */
export function monthWindows(now: Date): { current: Window; previous: Window } {
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const elapsed = now.getTime() - start.getTime()
  const lastOfPrevious = new Date(start.getTime() - 1)
  const previousEnd = new Date(
    Math.min(previousStart.getTime() + elapsed, lastOfPrevious.getTime())
  )
  return {
    current: { start, end: now },
    previous: { start: previousStart, end: previousEnd }
  }
}

export function inWindow(value: string | Date, window: Window) {
  const time = toDate(value).getTime()
  return time >= window.start.getTime() && time <= window.end.getTime()
}

export function daysBetween(from: string | Date, to: Date) {
  const a = toDate(from)
  const start = new Date(a.getFullYear(), a.getMonth(), a.getDate())
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((end.getTime() - start.getTime()) / 86_400_000)
}

export type Comparison = {
  trend: KpiTrend
  /** Variação relativa (0.12 = +12%). Ausente quando o anterior é zero. */
  ratio?: number
  /** Anterior zerado e atual positivo. */
  isNew?: boolean
}

export function compare(current: number, previous: number): Comparison {
  if (previous === 0) {
    return current === 0 ? { trend: 'neutral' } : { trend: 'up', isNew: true }
  }
  const ratio = (current - previous) / previous
  const rounded = Math.round(ratio * 100)
  return {
    trend: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'neutral',
    ratio
  }
}

export type MonthPoint = { month: Date; value: number }

/** Uma barra/ponto por mês (os últimos `months`, incluindo o atual). */
export function monthlySeries(
  entries: { date: string | Date; value: number }[],
  now: Date,
  months = 6
): MonthPoint[] {
  const points: MonthPoint[] = []
  const index = new Map<string, number>()
  for (let i = months - 1; i >= 0; i--) {
    const month = new Date(now.getFullYear(), now.getMonth() - i, 1)
    index.set(`${month.getFullYear()}-${month.getMonth()}`, points.length)
    points.push({ month, value: 0 })
  }
  for (const entry of entries) {
    const date = toDate(entry.date)
    const at = index.get(`${date.getFullYear()}-${date.getMonth()}`)
    if (at !== undefined && date.getTime() <= now.getTime()) {
      points[at].value += entry.value
    }
  }
  return points
}

const sum = <T>(list: T[], fn: (item: T) => number) =>
  list.reduce((acc, item) => acc + fn(item), 0)

export type Ranked = { id: string; label: string; value: number; count: number }

function rank<T>(
  list: T[],
  key: (item: T) => string,
  label: (item: T) => string,
  value: (item: T) => number
): Ranked[] {
  const groups = new Map<string, Ranked>()
  for (const item of list) {
    const id = key(item)
    const group = groups.get(id) ?? {
      id,
      label: label(item),
      value: 0,
      count: 0
    }
    group.value += value(item)
    group.count += 1
    groups.set(id, group)
  }
  return [...groups.values()].sort(
    (a, b) => b.value - a.value || b.count - a.count
  )
}

// --- Vendas ---------------------------------------------------------------

export type SaleLike = {
  id: string
  customerId: string
  customerName?: string
  resellerId?: string
  resellerName?: string
  saleDate: string
  totalAmount: unknown
  status: string
  numberInstallments?: number
  installmentsPaid?: number
  products?: unknown[]
}

/** Vendas que ainda não valem (pendentes) ou foram desfeitas. */
const NOT_COUNTED = new Set(['PENDING', 'CANCELLED'])
const OPEN_INSTALLMENTS = new Set([
  'INSTALLMENTS_PENDING',
  'INSTALLMENTS_OVERDUE'
])

export const isCountedSale = (sale: { status: string }) =>
  !NOT_COUNTED.has(sale.status)

/** Quanto falta receber da venda (parcelas ainda não pagas). */
export function saleOutstanding(sale: SaleLike) {
  if (!OPEN_INSTALLMENTS.has(sale.status)) return 0
  const total = amount(sale.totalAmount)
  const n = Math.max(1, sale.numberInstallments ?? 1)
  const paid = Math.min(n, Math.max(0, sale.installmentsPaid ?? 0))
  return (total * (n - paid)) / n
}

export function salesMetrics(sales: SaleLike[], now: Date) {
  const { current, previous } = monthWindows(now)
  const counted = sales.filter(isCountedSale)
  const inCurrent = counted.filter((s) => inWindow(s.saleDate, current))
  const inPrevious = counted.filter((s) => inWindow(s.saleDate, previous))
  const revenue = sum(inCurrent, (s) => amount(s.totalAmount))
  const revenuePrevious = sum(inPrevious, (s) => amount(s.totalAmount))
  const ticket = inCurrent.length ? revenue / inCurrent.length : 0
  const ticketPrevious = inPrevious.length
    ? revenuePrevious / inPrevious.length
    : 0
  const open = sales.filter((s) => saleOutstanding(s) > 0)
  const overdue = open.filter((s) => s.status === 'INSTALLMENTS_OVERDUE')
  const toConfirm = sales.filter((s) => s.status === 'PENDING')
  return {
    revenue,
    revenueComparison: compare(revenue, revenuePrevious),
    salesCount: inCurrent.length,
    ticket,
    ticketComparison: compare(ticket, ticketPrevious),
    receivable: sum(open, saleOutstanding),
    receivableCount: open.length,
    overdue: sum(overdue, saleOutstanding),
    overdueCount: overdue.length,
    toConfirmCount: toConfirm.length,
    toConfirmValue: sum(toConfirm, (s) => amount(s.totalAmount)),
    revenueSeries: monthlySeries(
      counted.map((s) => ({ date: s.saleDate, value: amount(s.totalAmount) })),
      now
    ),
    /** Atrasadas, maior saldo primeiro (para a lista do card). */
    overdueList: overdue
      .map((s) => ({ sale: s, outstanding: saleOutstanding(s) }))
      .sort((a, b) => b.outstanding - a.outstanding)
  }
}

/** Peças vendidas no mês (vendas que valem) e comparação com o anterior. */
export function piecesSold(sales: SaleLike[], now: Date) {
  const { current, previous } = monthWindows(now)
  const counted = sales.filter(isCountedSale)
  const pieces = (window: Window) =>
    sum(
      counted.filter((s) => inWindow(s.saleDate, window)),
      (s) => s.products?.length ?? 0
    )
  const value = pieces(current)
  return { value, comparison: compare(value, pieces(previous)) }
}

/** Faturamento do mês por revendedora (maior primeiro). */
export function revenueByReseller(sales: SaleLike[], now: Date) {
  const { current } = monthWindows(now)
  return rank(
    sales.filter((s) => isCountedSale(s) && inWindow(s.saleDate, current)),
    (s) => s.resellerId ?? '',
    (s) => s.resellerName ?? '',
    (s) => amount(s.totalAmount)
  )
}

// --- Produtos e estoque ----------------------------------------------------

export type ProductLike = {
  id: string
  modelId: string
  status: string
  salePrice: unknown
  unitCost?: unknown
}
export type ModelLike = {
  id: string
  name: unknown
  categoryId?: string
  suggestedPrice?: unknown
}
export type CategoryLike = { id: string; name: unknown }

/** Peças (e valor de venda) por categoria, maior primeiro. */
export function byCategory(
  products: ProductLike[],
  models: ModelLike[],
  categories: CategoryLike[]
) {
  const categoryOfModel = new Map(models.map((m) => [m.id, m.categoryId]))
  const names = new Map(categories.map((c) => [c.id, text(c.name)]))
  return rank(
    products,
    (p) => categoryOfModel.get(p.modelId) ?? '',
    (p) => names.get(categoryOfModel.get(p.modelId) ?? '') || '—',
    () => 1
  )
}

/** Peças agrupadas por modelo (quantidade e valor de venda). */
export function byModel(
  products: { modelId: string; modelName?: unknown; salePrice: unknown }[],
  models: ModelLike[] = []
) {
  const names = new Map(models.map((m) => [m.id, text(m.name)]))
  const groups = new Map<
    string,
    { id: string; label: string; count: number; value: number }
  >()
  for (const product of products) {
    const group = groups.get(product.modelId) ?? {
      id: product.modelId,
      label: text(product.modelName) || names.get(product.modelId) || '—',
      count: 0,
      value: 0
    }
    group.count += 1
    group.value += amount(product.salePrice)
    groups.set(product.modelId, group)
  }
  return [...groups.values()].sort(
    (a, b) => b.count - a.count || b.value - a.value
  )
}

export function stockMetrics(products: ProductLike[]) {
  const inStock = products.filter((p) => p.status === 'IN_STOCK')
  const assigned = products.filter((p) => p.status === 'ASSIGNED')
  const sold = products.filter((p) => p.status === 'SOLD')
  const stockValue = sum(inStock, (p) => amount(p.salePrice))
  const stockCost = sum(inStock, (p) => amount(p.unitCost))
  return {
    inStock: inStock.length,
    stockValue,
    stockCost,
    /** Margem bruta prevista das peças em estoque (0.55 = 55%). */
    margin: stockValue > 0 ? (stockValue - stockCost) / stockValue : 0,
    assigned: assigned.length,
    assignedValue: sum(assigned, (p) => amount(p.salePrice)),
    sold: sold.length
  }
}

// --- Resumo de produtos (agregado no banco) -------------------------------

/** Linha de `GET /products/summary`: peças de um modelo num status. */
export type ProductSummaryRow = {
  modelId: string
  status: string
  count: number
  totalCost: unknown
  totalSalePrice: unknown
}

/** Mesmo resultado de `stockMetrics`, a partir do resumo (sem baixar peça por peça). */
export function stockMetricsFromSummary(
  rows: Pick<
    ProductSummaryRow,
    'status' | 'count' | 'totalCost' | 'totalSalePrice'
  >[]
) {
  const of = (status: string) => rows.filter((r) => r.status === status)
  const inStock = of('IN_STOCK')
  const stockValue = sum(inStock, (r) => amount(r.totalSalePrice))
  const stockCost = sum(inStock, (r) => amount(r.totalCost))
  return {
    inStock: sum(inStock, (r) => r.count),
    stockValue,
    stockCost,
    margin: stockValue > 0 ? (stockValue - stockCost) / stockValue : 0,
    assigned: sum(of('ASSIGNED'), (r) => r.count),
    assignedValue: sum(of('ASSIGNED'), (r) => amount(r.totalSalePrice)),
    sold: sum(of('SOLD'), (r) => r.count)
  }
}

/** Mesmo resultado de `byCategory` das peças em estoque, a partir do resumo. */
export function stockByCategoryFromSummary(
  rows: ProductSummaryRow[],
  models: ModelLike[],
  categories: CategoryLike[],
  status = 'IN_STOCK'
) {
  const categoryOfModel = new Map(models.map((m) => [m.id, m.categoryId]))
  const names = new Map(categories.map((c) => [c.id, text(c.name)]))
  const groups = new Map<string, Ranked>()
  for (const row of rows) {
    if (row.status !== status) continue
    const id = categoryOfModel.get(row.modelId) ?? ''
    const group = groups.get(id) ?? {
      id,
      label: names.get(id) || '—',
      value: 0,
      count: 0
    }
    group.value += row.count
    group.count += row.count
    groups.set(id, group)
  }
  return [...groups.values()].sort(
    (a, b) => b.value - a.value || b.count - a.count
  )
}

/** Linha de `GET /products/summary/by-category`. */
export type ProductCategorySummaryRow = {
  categoryId: string
  status: string
  count: number
  totalCost: unknown
  totalSalePrice: unknown
}

/** Peças por categoria num status, a partir do resumo por categoria. */
export function stockByCategoryFromCategorySummary(
  rows: ProductCategorySummaryRow[],
  categories: CategoryLike[],
  status = 'IN_STOCK'
) {
  const names = new Map(categories.map((c) => [c.id, text(c.name)]))
  return rows
    .filter((row) => row.status === status)
    .map(
      (row): Ranked => ({
        id: row.categoryId,
        label: names.get(row.categoryId) || '—',
        value: row.count,
        count: row.count
      })
    )
    .sort((a, b) => b.value - a.value || b.count - a.count)
}

/**
 * Peças por situação de cada modelo (para a lista de modelos).
 *
 * `total` ("Peças" do modelo) conta as peças VIVAS: estoque, com revendedora,
 * vendidas, reservadas (QUARANTINE) e no fornecedor (AT_SUPPLIER). Perdidas
 * (LOST) ficam de fora: numa troca a original vira LOST e nasce uma peça nova,
 * então excluir LOST mantém o total estável sem precisar saber qual peça nasceu
 * de troca; reembolso e perda sem solução reduzem o total, como deve ser. O
 * painel "peças por status" continua listando LOST à parte.
 */
export function modelCountsFromSummary(rows: ProductSummaryRow[]) {
  const byModel = new Map<
    string,
    {
      total: number
      inStock: number
      assigned: number
      sold: number
      stockCost: number
    }
  >()
  for (const row of rows) {
    const entry = byModel.get(row.modelId) ?? {
      total: 0,
      inStock: 0,
      assigned: 0,
      sold: 0,
      stockCost: 0
    }
    if (row.status !== 'LOST') entry.total += row.count
    if (row.status === 'IN_STOCK') {
      entry.inStock += row.count
      entry.stockCost += amount(row.totalCost)
    } else if (row.status === 'ASSIGNED') entry.assigned += row.count
    else if (row.status === 'SOLD') entry.sold += row.count
    byModel.set(row.modelId, entry)
  }
  return byModel
}

// --- Lotes e fornecedores --------------------------------------------------

export type BatchLike = {
  id: string
  arrivalDate: string
  supplierId: string
  supplierName: string
  totalItems: number
  totalCost: unknown
}

export function batchesMetrics(batches: BatchLike[], now: Date) {
  const { current, previous } = monthWindows(now)
  const thisMonth = batches.filter((b) => inWindow(b.arrivalDate, current))
  const lastMonth = batches.filter((b) => inWindow(b.arrivalDate, previous))
  const pieces = sum(thisMonth, (b) => b.totalItems)
  const totalPieces = sum(batches, (b) => b.totalItems)
  const totalCost = sum(batches, (b) => amount(b.totalCost))
  const last = [...batches]
    .filter((b) => toDate(b.arrivalDate).getTime() <= now.getTime())
    .sort(
      (a, b) =>
        toDate(b.arrivalDate).getTime() - toDate(a.arrivalDate).getTime()
    )[0]
  return {
    piecesThisMonth: pieces,
    piecesComparison: compare(
      pieces,
      sum(lastMonth, (b) => b.totalItems)
    ),
    batchesThisMonth: thisMonth.length,
    costThisMonth: sum(thisMonth, (b) => amount(b.totalCost)),
    totalPieces,
    totalCost,
    averageUnitCost: totalPieces > 0 ? totalCost / totalPieces : 0,
    lastBatch: last,
    piecesSeries: monthlySeries(
      batches.map((b) => ({ date: b.arrivalDate, value: b.totalItems })),
      now
    )
  }
}

export function suppliersMetrics(
  suppliers: { id: string }[],
  batches: BatchLike[],
  now: Date,
  activeDays = 90
) {
  const recent = new Set(
    batches
      .filter((b) => {
        const days = daysBetween(b.arrivalDate, now)
        return days >= 0 && days <= activeDays
      })
      .map((b) => b.supplierId)
  )
  return {
    total: suppliers.length,
    active: suppliers.filter((s) => recent.has(s.id)).length,
    totalCost: sum(batches, (b) => amount(b.totalCost)),
    totalPieces: sum(batches, (b) => b.totalItems),
    ranking: rank(
      batches,
      (b) => b.supplierId,
      (b) => b.supplierName,
      (b) => amount(b.totalCost)
    ).map((r) => ({
      ...r,
      pieces: sum(
        batches.filter((b) => b.supplierId === r.id),
        (b) => b.totalItems
      )
    }))
  }
}

// --- Romaneios (envios) ----------------------------------------------------

export type ShipmentLike = {
  id: string
  createdAt: string
  status: string
  products: { salePrice: unknown }[]
}

export function shipmentsMetrics(shipments: ShipmentLike[], now: Date) {
  const { current, previous } = monthWindows(now)
  const valid = shipments.filter((s) => s.status !== 'CANCELLED')
  const pieces = (list: ShipmentLike[]) =>
    sum(list, (s) => s.products?.length ?? 0)
  const pending = shipments.filter((s) => s.status === 'PENDING')
  const approved = shipments.filter((s) => s.status === 'APPROVED')
  const open = [...pending, ...approved]
  const piecesThisMonth = pieces(
    valid.filter((s) => inWindow(s.createdAt, current))
  )
  return {
    piecesThisMonth,
    piecesComparison: compare(
      piecesThisMonth,
      pieces(valid.filter((s) => inWindow(s.createdAt, previous)))
    ),
    pending: pending.length,
    pendingPieces: pieces(pending),
    approved: approved.length,
    approvedPieces: pieces(approved),
    deliveredThisMonth: shipments.filter(
      (s) => s.status === 'DELIVERED' && inWindow(s.createdAt, current)
    ).length,
    openValue: sum(open, (s) =>
      sum(s.products ?? [], (p) => amount(p.salePrice))
    ),
    piecesSeries: monthlySeries(
      valid.map((s) => ({
        date: s.createdAt,
        value: s.products?.length ?? 0
      })),
      now
    )
  }
}

// --- Devoluções ------------------------------------------------------------

export type ReturnLike = {
  id: string
  createdAt: string
  status: string
  products: { status?: string }[]
}

/** Peças que seguem valendo: recusadas e canceladas não contam. */
const livePieces = (r: { products?: { status?: string }[] }) =>
  (r.products ?? []).filter(
    (p) => p.status !== 'REJECTED' && p.status !== 'CANCELLED'
  ).length

export function returnsMetrics(returns: ReturnLike[], now: Date) {
  const { current, previous } = monthWindows(now)
  const valid = returns.filter(
    (r) => r.status !== 'CANCELLED' && r.status !== 'REJECTED'
  )
  const pieces = (list: ReturnLike[]) => sum(list, livePieces)
  const piecesThisMonth = pieces(
    valid.filter((r) => inWindow(r.createdAt, current))
  )
  const pending = returns.filter((r) => r.status === 'PENDING')
  const approved = returns.filter(
    (r) => r.status === 'APPROVED' || r.status === 'PARTIALLY_ACCEPTED'
  )
  return {
    piecesThisMonth,
    piecesComparison: compare(
      piecesThisMonth,
      pieces(valid.filter((r) => inWindow(r.createdAt, previous)))
    ),
    pending: pending.length,
    pendingPieces: pieces(pending),
    approved: approved.length,
    approvedPieces: pieces(approved),
    piecesSeries: monthlySeries(
      valid.map((r) => ({ date: r.createdAt, value: livePieces(r) })),
      now
    )
  }
}

// --- Transferências --------------------------------------------------------

export type TransferLike = {
  id: string
  transferDate: string
  status: string
  products: { status?: string; salePrice: unknown }[]
  fromResellerId: string
  toResellerId: string
}

export function transfersMetrics(
  transfers: TransferLike[],
  now: Date,
  me?: string
) {
  const { current, previous } = monthWindows(now)
  const finished = transfers.filter((t) => t.status === 'FINISHED')
  const finishedThisMonth = finished.filter((t) =>
    inWindow(t.transferDate, current)
  )
  return {
    finishedThisMonth: finishedThisMonth.length,
    finishedComparison: compare(
      finishedThisMonth.length,
      finished.filter((t) => inWindow(t.transferDate, previous)).length
    ),
    // só vale o que foi de fato transferido (peças feitas)
    valueThisMonth: sum(finishedThisMonth, (t) =>
      sum(
        t.products.filter((p) => p.status === 'DONE'),
        (p) => amount(p.salePrice)
      )
    ),
    pending: transfers.filter((t) => t.status === 'PENDING').length,
    approved: transfers.filter(
      (t) => t.status === 'APPROVED' || t.status === 'PARTIALLY_ACCEPTED'
    ).length,
    received: me ? finished.filter((t) => t.toResellerId === me).length : 0,
    sent: me ? finished.filter((t) => t.fromResellerId === me).length : 0,
    finishedSeries: monthlySeries(
      finished.map((t) => ({ date: t.transferDate, value: 1 })),
      now
    )
  }
}

// --- Modelos ---------------------------------------------------------------

export function modelsMetrics(
  models: ModelLike[],
  products: ProductLike[],
  categories: CategoryLike[]
) {
  const inStock = new Set(
    products.filter((p) => p.status === 'IN_STOCK').map((p) => p.modelId)
  )
  const soldByModel = new Map<string, number>()
  for (const product of products) {
    if (product.status !== 'SOLD') continue
    soldByModel.set(
      product.modelId,
      (soldByModel.get(product.modelId) ?? 0) + 1
    )
  }
  const prices = models.map((m) => amount(m.suggestedPrice)).filter((p) => p)
  return {
    total: models.length,
    categories: categories.length,
    averagePrice: prices.length ? sum(prices, (p) => p) / prices.length : 0,
    /** Sem peça no estoque central; os mais vendidos primeiro (repor). */
    outOfStock: models
      .filter((m) => !inStock.has(m.id))
      .map((m) => ({
        id: m.id,
        label: text(m.name),
        price: amount(m.suggestedPrice),
        sold: soldByModel.get(m.id) ?? 0
      }))
      .sort((a, b) => b.sold - a.sold || a.label.localeCompare(b.label))
  }
}

/** Mesmo resultado de `modelsMetrics`, a partir do resumo de produtos. */
export function modelsMetricsFromSummary(
  models: ModelLike[],
  rows: ProductSummaryRow[],
  categories: CategoryLike[]
) {
  const inStock = new Set(
    rows.filter((r) => r.status === 'IN_STOCK').map((r) => r.modelId)
  )
  const soldByModel = new Map<string, number>()
  for (const row of rows) {
    if (row.status !== 'SOLD') continue
    soldByModel.set(
      row.modelId,
      (soldByModel.get(row.modelId) ?? 0) + row.count
    )
  }
  const prices = models.map((m) => amount(m.suggestedPrice)).filter((p) => p)
  return {
    total: models.length,
    categories: categories.length,
    averagePrice: prices.length ? sum(prices, (p) => p) / prices.length : 0,
    outOfStock: models
      .filter((m) => !inStock.has(m.id))
      .map((m) => ({
        id: m.id,
        label: text(m.name),
        price: amount(m.suggestedPrice),
        sold: soldByModel.get(m.id) ?? 0
      }))
      .sort((a, b) => b.sold - a.sold || a.label.localeCompare(b.label))
  }
}

// --- Clientes --------------------------------------------------------------

export function customersMetrics(
  customers: { id: string; name: unknown }[],
  sales: SaleLike[],
  now: Date,
  inactiveDays = 60
) {
  const { current, previous } = monthWindows(now)
  const valid = sales.filter((s) => s.status !== 'CANCELLED')
  const byCustomer = new Map<
    string,
    { first: number; last: number; count: number; total: number }
  >()
  for (const sale of valid) {
    const time = toDate(sale.saleDate).getTime()
    const entry = byCustomer.get(sale.customerId) ?? {
      first: time,
      last: time,
      count: 0,
      total: 0
    }
    entry.first = Math.min(entry.first, time)
    entry.last = Math.max(entry.last, time)
    entry.count += 1
    entry.total += amount(sale.totalAmount)
    byCustomer.set(sale.customerId, entry)
  }
  const buyers = (window: Window) =>
    new Set(
      valid.filter((s) => inWindow(s.saleDate, window)).map((s) => s.customerId)
    ).size
  const buyersThisMonth = buyers(current)

  // Compradoras distintas por mês (não soma: cada cliente conta uma vez).
  const perMonth = new Map<string, Set<string>>()
  for (const sale of valid) {
    const date = toDate(sale.saleDate)
    const key = `${date.getFullYear()}-${date.getMonth()}`
    const set = perMonth.get(key) ?? new Set<string>()
    set.add(sale.customerId)
    perMonth.set(key, set)
  }
  const buyersSeries = monthlySeries([], now).map((point) => ({
    ...point,
    value:
      perMonth.get(`${point.month.getFullYear()}-${point.month.getMonth()}`)
        ?.size ?? 0
  }))

  const inactive = customers
    .map((c) => {
      const entry = byCustomer.get(c.id)
      return {
        id: c.id,
        label: text(c.name),
        lastPurchase: entry ? new Date(entry.last) : undefined,
        days: entry ? daysBetween(new Date(entry.last), now) : undefined,
        total: entry?.total ?? 0
      }
    })
    .filter((c) => c.days === undefined || c.days > inactiveDays)
    .sort((a, b) => b.total - a.total || (b.days ?? 1e9) - (a.days ?? 1e9))

  return {
    total: customers.length,
    buyersThisMonth,
    buyersComparison: compare(buyersThisMonth, buyers(previous)),
    newThisMonth: customers.filter((c) => {
      const entry = byCustomer.get(c.id)
      return !!entry && inWindow(new Date(entry.first), current)
    }).length,
    recurring: customers.filter((c) => (byCustomer.get(c.id)?.count ?? 0) >= 2)
      .length,
    inactive,
    buyersSeries
  }
}
