import type {
  BaseMetal,
  BatchItemSpecDto,
  ItemSpecEvaluationDto,
  UpsertBatchItemSpecDto,
  UpsertModelSupplierSpecDto
} from '@/api/model'

/** Metal-base, lista fechada (espelha o backend). */
export const BASE_METALS: BaseMetal[] = [
  'BRASS',
  'ZAMAC',
  'COPPER',
  'STEEL',
  'OTHER'
]

/** Limites: peso até 3 casas, milésimos numeric(5,1), tolerância 0 a 100. */
/** Limite duro do peso por peça (g); acima disso o valor é recusado. */
export const WEIGHT_LIMIT = { places: 3, max: 10000 }
/** Acima disso (g por peça) a tela pede confirmação explícita antes de gravar. */
export const WEIGHT_CONFIRM_G = 500
export const PLATING_LIMIT = { places: 1, max: 9999.9 }
export const TOLERANCE_LIMIT = { places: 2, max: 100 }

export type FieldError = {
  code: 'invalid' | 'negative' | 'positive' | 'decimals' | 'range' | 'required'
  places?: number
  max?: number
}

export type SpecNumber =
  | { status: 'empty' }
  | { status: 'ok'; value: number }
  | { status: 'invalid' | 'negative' | 'decimals' | 'range' }

const GROUPED = /^[1-9]\d{0,2}(\.\d{3})+$/

/**
 * Lê peso ou milésimos digitados, sem regra de milhar: vírgula é sempre o
 * decimal (pontos antes dela só valem como agrupamento correto, "1.250,5");
 * sem vírgula, um único ponto é decimal ("2.357" é 2,357; "1.250" é 1,25).
 * Mais de um ponto sem vírgula é ambíguo e recusado. Dinheiro continua em
 * `parseMoneyDetailed`, que tem outra regra.
 */
export function parseSpecNumber(
  raw: string | undefined,
  limit: { places: number; max: number }
): SpecNumber {
  const text = (raw ?? '').trim()
  if (!text) return { status: 'empty' }
  if (text.startsWith('-')) return { status: 'negative' }

  let integer: string
  let fraction = ''
  if (text.includes(',')) {
    const parts = text.split(',')
    if (parts.length !== 2 || !/^\d+$/.test(parts[1])) {
      return { status: 'invalid' }
    }
    if (!/^\d+$/.test(parts[0]) && !GROUPED.test(parts[0])) {
      return { status: 'invalid' }
    }
    integer = parts[0].replace(/\./g, '')
    fraction = parts[1]
  } else {
    const dots = text.split('.').length - 1
    if (dots === 0 && /^\d+$/.test(text)) {
      integer = text
    } else if (dots === 1 && /^\d+\.\d+$/.test(text)) {
      ;[integer, fraction] = text.split('.')
    } else {
      return { status: 'invalid' }
    }
  }
  if (fraction.length > limit.places) return { status: 'decimals' }
  const value = Number(fraction ? `${integer}.${fraction}` : integer)
  return value > limit.max ? { status: 'range' } : { status: 'ok', value }
}

/** O maior peso acima de `WEIGHT_CONFIRM_G` entre os informados, ou `null` se nenhum passa disso. */
export function heaviestWeight(
  ...values: (number | null | undefined)[]
): number | null {
  const heavy = values.filter(
    (value): value is number => value != null && value > WEIGHT_CONFIRM_G
  )
  return heavy.length ? Math.max(...heavy) : null
}

function fieldError(
  parsed: Exclude<SpecNumber, { status: 'empty' | 'ok' }>,
  limit: { places: number; max: number }
): FieldError {
  return { code: parsed.status, places: limit.places, max: limit.max }
}

/** Campo numérico opcional: vazio vira `null`, erro vira `FieldError`. */
function readField(
  raw: string,
  limit: { places: number; max: number }
): { value: number | null } | { error: FieldError } {
  const parsed = parseSpecNumber(raw, limit)
  if (parsed.status === 'empty') return { value: null }
  if (parsed.status === 'ok') return { value: parsed.value }
  return { error: fieldError(parsed, limit) }
}

export type ModelSpecForm = {
  weight: string
  plating: string
  metal: BaseMetal | ''
  tolerance: string
}
type ModelSpecField = 'weight' | 'plating' | 'tolerance'

export type ModelSpecResult =
  | { ok: true; dto: UpsertModelSupplierSpecDto }
  | { ok: false; errors: Partial<Record<ModelSpecField, FieldError>> }

/** Valida o combinado de um modelo com um fornecedor (vazio limpa; tolerância vazia é omitida). */
export function validateModelSpec(form: ModelSpecForm): ModelSpecResult {
  const errors: Partial<Record<ModelSpecField, FieldError>> = {}
  const weight = readField(form.weight, WEIGHT_LIMIT)
  const plating = readField(form.plating, PLATING_LIMIT)
  const tolerance = readField(form.tolerance, TOLERANCE_LIMIT)
  if ('error' in weight) errors.weight = weight.error
  if ('error' in plating) errors.plating = plating.error
  if ('error' in tolerance) errors.tolerance = tolerance.error
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return {
    ok: true,
    dto: {
      agreedWeightG: (weight as { value: number | null }).value,
      agreedPlatingMilesimos: (plating as { value: number | null }).value,
      agreedBaseMetal: form.metal || null,
      ...((tolerance as { value: number | null }).value !== null
        ? { weightTolerancePct: (tolerance as { value: number }).value }
        : {})
    }
  }
}

export type ItemSpecForm = {
  agreedWeight: string
  agreedPlating: string
  agreedMetal: BaseMetal | ''
  tolerance: string
  measuredWeight: string
  declaredPlating: string
  declaredMetal: BaseMetal | ''
  reportRef: string
}
type ItemSpecField =
  | 'agreedWeight'
  | 'agreedPlating'
  | 'tolerance'
  | 'measuredWeight'
  | 'declaredPlating'

export type ItemSpecResult =
  | { ok: true; dto: UpsertBatchItemSpecDto }
  | { ok: false; errors: Partial<Record<ItemSpecField, FieldError>> }

export const numberToText = (value: number | null | undefined) =>
  value == null ? '' : String(value).replace('.', ',')

/** Formulário do item a partir do que o servidor devolveu (números em pt-BR). */
export function itemFormFrom(item: BatchItemSpecDto): ItemSpecForm {
  return {
    agreedWeight: numberToText(item.agreedWeightG),
    agreedPlating: numberToText(item.agreedPlatingMilesimos),
    agreedMetal: item.agreedBaseMetal ?? '',
    tolerance: numberToText(item.tolerancePct),
    measuredWeight: numberToText(item.measuredAvgWeightG),
    declaredPlating: numberToText(item.declaredPlatingMilesimos),
    declaredMetal: item.declaredBaseMetal ?? '',
    reportRef: item.reportRef ?? ''
  }
}

/**
 * Valida a conferência de um item. Manda todos os campos: vazio vira `null`
 * (limpa); só a tolerância vazia é omitida (o servidor mantém a atual).
 */
export function validateItemSpec(form: ItemSpecForm): ItemSpecResult {
  const errors: Partial<Record<ItemSpecField, FieldError>> = {}
  const read = (
    field: ItemSpecField,
    raw: string,
    limit: typeof WEIGHT_LIMIT
  ) => {
    const out = readField(raw, limit)
    if ('error' in out) {
      errors[field] = out.error
      return null
    }
    return out.value
  }
  const agreedWeight = read('agreedWeight', form.agreedWeight, WEIGHT_LIMIT)
  const agreedPlating = read('agreedPlating', form.agreedPlating, PLATING_LIMIT)
  const tolerance = read('tolerance', form.tolerance, TOLERANCE_LIMIT)
  const measured = read('measuredWeight', form.measuredWeight, WEIGHT_LIMIT)
  const declared = read('declaredPlating', form.declaredPlating, PLATING_LIMIT)
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  const reportRef = form.reportRef.trim()
  return {
    ok: true,
    dto: {
      agreedWeightG: agreedWeight,
      agreedPlatingMilesimos: agreedPlating,
      agreedBaseMetal: form.agreedMetal || null,
      ...(tolerance !== null ? { weightTolerancePct: tolerance } : {}),
      measuredAvgWeightG: measured,
      declaredPlatingMilesimos: declared,
      declaredBaseMetal: form.declaredMetal || null,
      reportRef: reportRef || null
    }
  }
}

/** `true` se o formulário muda o combinado (a cópia do lote), não só o que veio. */
export function agreedChanged(form: ItemSpecForm, item: BatchItemSpecDto) {
  const same = (
    raw: string,
    current: number | null,
    limit: typeof WEIGHT_LIMIT
  ) => {
    const parsed = parseSpecNumber(raw, limit)
    if (parsed.status === 'empty') return current === null
    return parsed.status === 'ok' && parsed.value === current
  }
  const toleranceParsed = parseSpecNumber(form.tolerance, TOLERANCE_LIMIT)
  const toleranceSame =
    toleranceParsed.status === 'empty' ||
    (toleranceParsed.status === 'ok' &&
      toleranceParsed.value === item.tolerancePct)
  return !(
    same(form.agreedWeight, item.agreedWeightG, WEIGHT_LIMIT) &&
    same(form.agreedPlating, item.agreedPlatingMilesimos, PLATING_LIMIT) &&
    (form.agreedMetal || null) === (item.agreedBaseMetal ?? null) &&
    toleranceSame
  )
}

/** Peso por peça: obrigatório (remover é outra ação, com `null`). */
export function validatePieceWeight(
  raw: string
): { ok: true; value: number } | { ok: false; error: FieldError } {
  const parsed = parseSpecNumber(raw, WEIGHT_LIMIT)
  if (parsed.status === 'empty')
    return { ok: false, error: { code: 'required' } }
  if (parsed.status !== 'ok') {
    return { ok: false, error: fieldError(parsed, WEIGHT_LIMIT) }
  }
  // 0 g por peça não existe (o backend também recusa): remover é outra ação.
  if (parsed.value <= 0) return { ok: false, error: { code: 'positive' } }
  return { ok: true, value: parsed.value }
}

/** Combinado de 0 g ou tolerância de 100% fazem o peso sempre aprovar (o backend aceita; a tela avisa). */
export function weightNeverFails(
  agreedWeightG: number | null | undefined,
  tolerancePct: number | null | undefined
): boolean {
  return agreedWeightG === 0 || (tolerancePct ?? 0) >= 100
}

export type CriterionKey = 'weight' | 'plating' | 'metal'

/** Peso, banho e metal com o estado de cada critério (`OK`, `OUT` ou `NO_DATA`). */
export function criteriaRows(evaluation: ItemSpecEvaluationDto) {
  return (['weight', 'plating', 'metal'] as const).map((key) => ({
    key,
    state: evaluation.criteria[key]
  }))
}

const SKIP_REASONS = [
  'NOT_IN_STOCK',
  'IN_PENDING_SHIPMENT',
  'IN_PENDING_SALE',
  'ALREADY_OPEN',
  'NO_SUPPLIER'
]

/** Chave de mensagem do motivo da peça ignorada (motivo novo no servidor não quebra a tela). */
export function skipReasonKey(reason: string) {
  return SKIP_REASONS.includes(reason) ? reason : 'UNKNOWN'
}

/** Desvio de peso em %, com sinal e 1 casa ("−3,5%"); vazio é "sem dado" na tela. */
export function formatDeviation(pct: number, locale: string) {
  const rounded = Math.round(pct * 10) / 10
  const text = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1
  }).format(Math.abs(rounded))
  if (rounded < 0) return `−${text}%`
  return rounded > 0 ? `+${text}%` : `${text}%`
}
