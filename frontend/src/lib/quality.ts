import type { QualityOutcome } from '@/api/model'

/** Dias no fornecedor acima dos quais a pendência é "atrasada" (espelha o backend). */
export const SUPPLIER_OVERDUE_DAYS = 30

/** Todos os estados da peça, na ordem usada em filtros e abas. */
export const PRODUCT_STATUSES = [
  'IN_STOCK',
  'ASSIGNED',
  'SOLD',
  'QUARANTINE',
  'AT_SUPPLIER',
  'LOST'
] as const

/** Reservada, com o fornecedor ou perdida: fora de venda, romaneio e estoque. */
export const NON_SELLABLE_STATUSES = ['QUARANTINE', 'AT_SUPPLIER', 'LOST']

/** `true` se a peça pode aparecer num seletor de venda/romaneio (sem status = confia no servidor). */
export function isSellableStatus(status: string | null | undefined) {
  return !status || !NON_SELLABLE_STATUSES.includes(status)
}

export function isOverdue(days: number | null | undefined) {
  return days != null && days > SUPPLIER_OVERDUE_DAYS
}

/** Chave de mensagem e contagem para "N dias"; `notSent` quando a peça ainda não foi enviada. */
export function formatDaysAtSupplier(days: number | null | undefined) {
  return days == null
    ? { key: 'notSent' as const, count: 0 }
    : { key: 'days' as const, count: days }
}

/** Custo da peça nas telas de qualidade: compra + custo com o fornecedor. */
export function pieceTotalCost(unitCost: number, supplierCost: number) {
  return Math.round((unitCost + supplierCost) * 100) / 100
}

export type ResolveError =
  | 'refundRequired'
  | 'refundTooHigh'
  | 'rebathInvalid'
  | 'moneyInvalid'
  | 'moneyNegative'
  | 'moneyDecimals'

export type ResolveDraft = {
  outcome: QualityOutcome
  rebathCost?: string
  refundAmount?: string
  /** Custo de compra da peça (teto do reembolso). */
  unitCost: number
}

export type ResolveResult =
  | {
      ok: true
      dto: {
        outcome: QualityOutcome
        rebathCost?: number
        refundAmount?: number
      }
    }
  | { ok: false; error: ResolveError }

export type MoneyParse =
  | { status: 'empty' }
  | { status: 'ok'; value: number }
  | { status: 'invalid' | 'negative' | 'decimals' }

/** Milhar pt-BR: o primeiro grupo não começa em 0 ("0.500" são 3 casas, não 500 reais). */
const THOUSANDS = /^[1-9]\d{0,2}(\.\d{3})+$/

/**
 * Lê valor em reais no formato pt-BR. Com vírgula: pontos são milhar
 * ("1.200,50"). Sem vírgula e com ponto: ponto é decimal se o trecho depois
 * do último ponto tem 1 ou 2 dígitos ("30.5"); com 3 dígitos em grupos de
 * milhar é milhar ("1.200"). Mais de 2 casas decimais e negativo são recusados.
 */
export function parseMoneyDetailed(raw: string | undefined): MoneyParse {
  const text = (raw ?? '').trim()
  if (!text) return { status: 'empty' }
  const negative = text.startsWith('-')
  const body = negative ? text.slice(1) : text

  let integer: string
  let fraction = ''
  if (body.includes(',')) {
    const parts = body.split(',')
    if (parts.length !== 2 || !/^\d+$/.test(parts[1])) {
      return { status: 'invalid' }
    }
    integer = parts[0]
    fraction = parts[1]
    if (!/^\d+$/.test(integer) && !THOUSANDS.test(integer)) {
      return { status: 'invalid' }
    }
    integer = integer.replace(/\./g, '')
  } else if (body.includes('.')) {
    if (THOUSANDS.test(body)) {
      integer = body.replace(/\./g, '')
    } else {
      const match = /^(\d+)\.(\d+)$/.exec(body)
      if (!match) return { status: 'invalid' }
      integer = match[1]
      fraction = match[2]
    }
  } else if (/^\d+$/.test(body)) {
    integer = body
  } else {
    return { status: 'invalid' }
  }

  if (negative) return { status: 'negative' }
  if (fraction.length > 2) return { status: 'decimals' }
  return {
    status: 'ok',
    value: Number(fraction ? `${integer}.${fraction}` : integer)
  }
}

/** Valor em reais; vazio vira `undefined`, texto inválido vira `NaN`. */
export function parseMoney(raw: string | undefined) {
  const parsed = parseMoneyDetailed(raw)
  if (parsed.status === 'empty') return undefined
  return parsed.status === 'ok' ? parsed.value : Number.NaN
}

const MONEY_ERRORS: Record<'invalid' | 'negative' | 'decimals', ResolveError> =
  {
    invalid: 'moneyInvalid',
    negative: 'moneyNegative',
    decimals: 'moneyDecimals'
  }
const moneyError = (status: 'invalid' | 'negative' | 'decimals') =>
  MONEY_ERRORS[status]

/** Valida o desfecho de uma peça antes de enviar (o servidor valida de novo). */
export function validateResolve(draft: ResolveDraft): ResolveResult {
  const { outcome, unitCost } = draft
  if (outcome === 'REFUNDED') {
    const parsed = parseMoneyDetailed(draft.refundAmount)
    if (parsed.status === 'empty') return { ok: false, error: 'refundRequired' }
    if (parsed.status !== 'ok') {
      return { ok: false, error: moneyError(parsed.status) }
    }
    const refund = parsed.value
    if (refund > unitCost) return { ok: false, error: 'refundTooHigh' }
    return { ok: true, dto: { outcome, refundAmount: refund } }
  }
  if (outcome === 'REBATHED') {
    const parsed = parseMoneyDetailed(draft.rebathCost)
    if (parsed.status === 'empty') return { ok: true, dto: { outcome } }
    if (parsed.status !== 'ok') {
      return { ok: false, error: moneyError(parsed.status) }
    }
    return { ok: true, dto: { outcome, rebathCost: parsed.value } }
  }
  return { ok: true, dto: { outcome } }
}
