/** Regras de orders no front (espelham `order-status.ts` do backend). */
import type { GetOrdersPageParams } from '@/api/model'

export type OrderStatus = 'NEW' | 'CONTACTED' | 'CONFIRMED' | 'LOST' | 'EXPIRED'
export type OrderAction = 'CONTACTED' | 'LOST'

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'NEW',
  'CONTACTED',
  'CONFIRMED',
  'LOST',
  'EXPIRED'
]

/** Transições manuais: NEW → CONTACTED → LOST. CONFIRMED sai só pela confirmação (cria a venda), nunca pelo PATCH. */
const NEXT: Record<OrderStatus, OrderAction[]> = {
  NEW: ['CONTACTED'],
  CONTACTED: ['LOST'],
  CONFIRMED: [],
  LOST: [],
  EXPIRED: []
}

export function validNextStatuses(status: OrderStatus): OrderAction[] {
  return NEXT[status]
}

/** O backend põe a cliente na carteira da revendedora ao contatar ou vender. */
export function customerEntersPortfolio(status: OrderStatus): boolean {
  return status === 'CONTACTED' || status === 'CONFIRMED'
}

/** Cores dos chips de status (mesmos tokens de badge das outras telas). */
export const orderStatusClass: Record<OrderStatus, string> = {
  NEW: 'bg-badge-1 text-badge-text-1',
  CONTACTED: 'bg-badge-5 text-badge-text-5',
  CONFIRMED: 'bg-badge-4 text-badge-text-4',
  LOST: 'bg-badge-6 text-badge-text-6',
  EXPIRED: 'bg-badge-3 text-badge-text-3'
}

type PageEnvelope = {
  data?: { items?: { id: string; status: string }[] }
}

/**
 * Troca o status de um order dentro de uma resposta em cache (envelope
 * `{ data: { items } }`), para a atualização otimista. Formato desconhecido
 * volta intacto.
 */
export function patchOrderStatusInCache(
  old: unknown,
  id: string,
  status: OrderStatus
): unknown {
  const envelope = old as PageEnvelope | undefined
  const items = envelope?.data?.items
  if (!envelope || !items) return old
  return {
    ...envelope,
    data: {
      ...envelope.data,
      items: items.map((item) => (item.id === id ? { ...item, status } : item))
    }
  }
}

type DetailEnvelope = {
  data?: { items?: { id: string; availability: string; nearby?: unknown[] }[] }
}

/**
 * Troca a conferência de um item dentro do detalhe em cache (envelope
 * `{ data: { items } }`), para a atualização otimista. A proximidade só vale
 * para "Não tenho" e quem a calcula é o servidor, então sai daqui vazia.
 */
export function patchItemAvailabilityInCache(
  old: unknown,
  itemId: string,
  availability: string
): unknown {
  const envelope = old as DetailEnvelope | undefined
  const items = envelope?.data?.items
  if (!envelope || !items) return old
  return {
    ...envelope,
    data: {
      ...envelope.data,
      items: items.map((item) =>
        item.id === itemId ? { ...item, availability, nearby: [] } : item
      )
    }
  }
}

type Range = { from?: string; to?: string } | undefined

/**
 * Estado da tabela do admin → parâmetros de `GET /orders/page`. O endpoint só
 * filtra por um status, uma revendedora, o período e a busca por texto, e só
 * ordena por data (padrão) ou por status (`NEW` antes dos demais; não há
 * sentido crescente/decrescente, então qualquer seta da coluna Status pede `sort=status`).
 */
export function toOrdersPageParams(query: {
  pageIndex: number
  pageSize: number
  columnFilters: { id: string; value: unknown }[]
  globalFilter?: string
  sorting?: { id: string; desc: boolean }[]
}): GetOrdersPageParams {
  const params: GetOrdersPageParams = {
    page: query.pageIndex + 1,
    limit: query.pageSize
  }
  // Busca no banco: código, peça ou cliente (o backend limita a 80 caracteres).
  const search = query.globalFilter?.trim()
  if (search) params.search = search.slice(0, 80)
  if (query.sorting?.some((entry) => entry.id === 'status')) {
    params.sort = 'status'
  }
  const first = (id: string) => {
    const value = query.columnFilters.find((entry) => entry.id === id)?.value
    return Array.isArray(value) ? value.map(String).find(Boolean) : undefined
  }
  const status = first('status')
  if (status && (ORDER_STATUSES as readonly string[]).includes(status)) {
    params.status = status as OrderStatus
  }
  const resellerId = first('resellerName')
  if (resellerId) params.resellerId = resellerId
  const date = query.columnFilters.find((entry) => entry.id === 'createdAt')
    ?.value as Range
  if (date?.from) params.start = date.from
  if (date?.to) params.end = date.to
  return params
}

/** Duração curta ("12 min", "1 h 30 min", "2 d") para o tempo até o contato. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—'
  }
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return '< 1 min'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    const rest = minutes % 60
    return rest ? `${hours} h ${rest} min` : `${hours} h`
  }
  const days = Math.floor(hours / 24)
  const restHours = hours % 24
  return restHours ? `${days} d ${restHours} h` : `${days} d`
}

/** "12,4 km" (uma casa, na língua da tela) ou "—" sem distância. */
export function formatDistanceKm(
  km: number | null | undefined,
  locale: string
): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '—'
  const n = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1
  }).format(km)
  return `${n} km`
}

/**
 * Desconto de cada regra depois de retirar peças: o total que fica (`keptCents`,
 * o mesmo do rodapé) rateado pelos valores das regras, com o resto de centavos
 * para as maiores sobras, de modo que a soma das regras bata com o total.
 */
export function scaleRuleDiscounts(
  rules: { discount: string }[],
  fullCents: number,
  keptCents: number
): number[] {
  const weights = rules.map((r) => Math.round(Number(r.discount) * 100))
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum === 0 || fullCents <= 0 || keptCents >= fullCents) return weights
  const target = Math.min(sum, Math.round((sum * keptCents) / fullCents))
  const floors = weights.map((w) => Math.floor((w * target) / sum))
  let rest = target - floors.reduce((a, b) => a + b, 0)
  const order = weights
    .map((w, i) => ({ i, frac: (w * target) % sum }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (const { i } of order) {
    if (rest === 0) break
    floors[i] += 1
    rest -= 1
  }
  return floors
}
