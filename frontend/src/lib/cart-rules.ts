/** Regras de carrinho e cupons no front (espelham o módulo `cart-rule` do backend). */
import { format } from 'date-fns'
import type {
  CartRuleDraftDto,
  CartRuleDto,
  CartRuleScopeDto,
  CreateCartRuleDto,
  GetCartRulesPageParams,
  UpdateCartRuleDto
} from '@/api/model'
import { campaignPatch } from '@/lib/campaigns'
import { normalizeDecimal, toHundredths } from '@/lib/promotions'

export type CartRuleKind = 'ORDER_DISCOUNT' | 'BUY_X_GET_Y' | 'BUNDLE'
export type CartRuleStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'EXHAUSTED'
export type RuleLostKind =
  | 'CONDITION_NOT_MET'
  | 'LIMIT_EXHAUSTED'
  | 'CUSTOMER_LIMIT'
  | 'RULE_UNAVAILABLE'

export const CART_RULE_KINDS: readonly CartRuleKind[] = [
  'ORDER_DISCOUNT',
  'BUY_X_GET_Y',
  'BUNDLE'
]
export const CART_RULE_STATUSES: readonly CartRuleStatus[] = [
  'SCHEDULED',
  'ACTIVE',
  'ENDED',
  'EXHAUSTED'
]

/** Cores dos chips de estado (mesmos tokens das promoções). */
export const cartRuleStatusClass: Record<CartRuleStatus, string> = {
  SCHEDULED: 'bg-badge-1 text-badge-text-1',
  ACTIVE: 'bg-badge-4 text-badge-text-4',
  ENDED: 'bg-badge-3 text-badge-text-3',
  EXHAUSTED: 'bg-badge-5 text-badge-text-5'
}

export type TierValues = { min: string; value: string }
export type BundleItemValues = { productModelId: string; quantity: string }

export type CartRuleFormValues = {
  name: string
  /** Vazio = regra automática. */
  code: string
  kind: CartRuleKind
  /** `datetime-local` (hora local, "AAAA-MM-DDTHH:mm"). */
  startsAt: string
  endsAt: string
  /** Campanha ligada; vazio = nenhuma. */
  campaignId: string
  scopeMode: 'ALL' | 'SELECT'
  models: string[]
  categories: string[]
  excludePromoted: boolean
  stackable: boolean
  priority: string
  maxUses: string
  perCustomerUses: string
  firstPurchaseOnly: boolean
  minOrderTotal: string
  minItems: string
  customerIds: string[]
  // ORDER_DISCOUNT
  discountKind: 'PERCENT' | 'AMOUNT'
  value: string
  maxDiscount: string
  tiersBy: 'NONE' | 'ITEMS' | 'TOTAL'
  tiers: TierValues[]
  // BUY_X_GET_Y
  buy: string
  get: string
  percentOff: string
  // BUNDLE
  bundleItems: BundleItemValues[]
  bundlePrice: string
}

export const emptyTier = (): TierValues => ({ min: '', value: '' })
export const emptyBundleItem = (): BundleItemValues => ({
  productModelId: '',
  quantity: '1'
})

export const emptyCartRuleValues = (): CartRuleFormValues => ({
  name: '',
  code: '',
  kind: 'ORDER_DISCOUNT',
  startsAt: '',
  endsAt: '',
  campaignId: '',
  scopeMode: 'ALL',
  models: [],
  categories: [],
  excludePromoted: false,
  stackable: true,
  priority: '100',
  maxUses: '',
  perCustomerUses: '',
  firstPurchaseOnly: false,
  minOrderTotal: '',
  minItems: '',
  customerIds: [],
  discountKind: 'PERCENT',
  value: '',
  maxDiscount: '',
  tiersBy: 'NONE',
  tiers: [],
  buy: '2',
  get: '1',
  percentOff: '100',
  bundleItems: [emptyBundleItem(), emptyBundleItem()],
  bundlePrice: ''
})

const toLocalInput = (iso: string | null) =>
  iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : ''
const toIso = (local: string) => new Date(local).toISOString()

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const num = (v: number | null) => (v === null ? '' : String(v))

type Params = Record<string, unknown>

function paramsToValues(
  kind: CartRuleKind,
  params: Params
): Partial<CartRuleFormValues> {
  if (kind === 'ORDER_DISCOUNT') {
    const tiers = Array.isArray(params.tiers) ? (params.tiers as Params[]) : []
    return {
      discountKind: params.discountKind === 'AMOUNT' ? 'AMOUNT' : 'PERCENT',
      value: text(params.value),
      maxDiscount: text(params.maxDiscount),
      tiersBy: tiers.length
        ? tiers[0].by === 'ITEMS'
          ? 'ITEMS'
          : 'TOTAL'
        : 'NONE',
      tiers: tiers.map((t) => ({ min: text(t.min), value: text(t.value) }))
    }
  }
  if (kind === 'BUY_X_GET_Y') {
    return {
      buy: text(params.buy),
      get: text(params.get),
      percentOff: text(params.percentOff) || '100'
    }
  }
  const items = Array.isArray(params.items) ? (params.items as Params[]) : []
  return {
    bundleItems: items.length
      ? items.map((i) => ({
          productModelId: text(i.productModelId),
          quantity: text(i.quantity)
        }))
      : [emptyBundleItem(), emptyBundleItem()],
    bundlePrice: text(params.bundlePrice)
  }
}

function scopeToValues(scope: CartRuleScopeDto) {
  const models = scope.models ?? []
  const categories = scope.categories ?? []
  const all = scope.all === true || (!models.length && !categories.length)
  return {
    scopeMode: (all ? 'ALL' : 'SELECT') as 'ALL' | 'SELECT',
    models,
    categories
  }
}

type CommonSource = Omit<CartRuleDraftDto, 'startsAt' | 'endsAt'> & {
  startsAt: string | null
  endsAt: string | null
}

function sourceToValues(source: CommonSource): CartRuleFormValues {
  return {
    ...emptyCartRuleValues(),
    name: source.name,
    code: source.code ?? '',
    kind: source.kind,
    startsAt: toLocalInput(source.startsAt),
    endsAt: toLocalInput(source.endsAt),
    campaignId: (source as { campaignId?: string | null }).campaignId ?? '',
    ...scopeToValues(source.scope),
    excludePromoted: source.excludePromoted,
    stackable: source.stackable,
    priority: String(source.priority),
    maxUses: num(source.maxUses),
    perCustomerUses: num(source.perCustomerUses),
    firstPurchaseOnly: source.firstPurchaseOnly,
    minOrderTotal: text(source.minOrderTotal),
    minItems: num(source.minItems),
    customerIds: source.customerIds,
    ...paramsToValues(source.kind, source.params)
  }
}

export const cartRuleToValues = (rule: CartRuleDto): CartRuleFormValues =>
  sourceToValues(rule)

/** O rascunho de "Duplicar" não está salvo: abre o formulário preenchido e salva por criação. */
export const draftToValues = (draft: CartRuleDraftDto): CartRuleFormValues =>
  sourceToValues(draft)

/**
 * O que a edição trava: depois do início, quase tudo (`structure`; ficam nome,
 * fim e aumento dos limites de uso); encerrada à mão, tudo menos o nome (`all`).
 */
export function editLocks(rule: CartRuleDto, now: Date = new Date()) {
  const all = rule.endedAt !== null
  return {
    structure: all || new Date(rule.startsAt).getTime() <= now.getTime(),
    all
  }
}

function buildParams(values: CartRuleFormValues): Params {
  if (values.kind === 'ORDER_DISCOUNT') {
    const params: Params = {
      discountKind: values.discountKind,
      value: normalizeDecimal(values.value)
    }
    if (values.discountKind === 'PERCENT' && values.maxDiscount.trim()) {
      params.maxDiscount = normalizeDecimal(values.maxDiscount)
    }
    if (values.tiersBy !== 'NONE' && values.tiers.length) {
      params.tiers = values.tiers.map((tier) => ({
        by: values.tiersBy,
        min:
          values.tiersBy === 'ITEMS'
            ? String(Number(tier.min))
            : normalizeDecimal(tier.min),
        value: normalizeDecimal(tier.value)
      }))
    }
    return params
  }
  if (values.kind === 'BUY_X_GET_Y') {
    return {
      buy: Number(values.buy),
      get: Number(values.get),
      percentOff: normalizeDecimal(values.percentOff.trim() || '100')
    }
  }
  return {
    items: values.bundleItems.map((item) => ({
      productModelId: item.productModelId,
      quantity: Number(item.quantity)
    })),
    bundlePrice: normalizeDecimal(values.bundlePrice)
  }
}

const orNull = (v: string) => (v.trim() ? Number(v) : null)

function buildScope(values: CartRuleFormValues): CartRuleScopeDto {
  return values.scopeMode === 'ALL'
    ? { all: true }
    : { models: values.models, categories: values.categories }
}

export function toCreateDto(values: CartRuleFormValues): CreateCartRuleDto {
  return {
    name: values.name.trim(),
    kind: values.kind,
    code: values.code.trim() ? values.code.trim().toUpperCase() : null,
    startsAt: toIso(values.startsAt),
    endsAt: toIso(values.endsAt),
    ...(values.campaignId ? { campaignId: values.campaignId } : {}),
    scope: buildScope(values),
    excludePromoted: values.excludePromoted,
    stackable: values.stackable,
    priority: Number(values.priority || 100),
    maxUses: orNull(values.maxUses),
    perCustomerUses: orNull(values.perCustomerUses),
    firstPurchaseOnly: values.firstPurchaseOnly,
    minOrderTotal: values.minOrderTotal.trim()
      ? normalizeDecimal(values.minOrderTotal)
      : null,
    minItems: orNull(values.minItems),
    params: buildParams(values),
    customerIds: values.customerIds
  }
}

/**
 * Só manda o que o servidor aceita: encerrada à mão, o nome; iniciada, nome,
 * fim e os limites de uso que mudaram; antes do início, tudo.
 */
export function toUpdateDto(
  values: CartRuleFormValues,
  rule: CartRuleDto,
  now: Date = new Date()
): UpdateCartRuleDto {
  const locks = editLocks(rule, now)
  const name = values.name.trim()
  if (locks.all) return { name }
  if (!locks.structure) {
    return {
      ...toCreateDto(values),
      ...campaignPatch(values.campaignId, rule.campaignId)
    }
  }
  const dto: UpdateCartRuleDto = {
    name,
    endsAt: toIso(values.endsAt),
    ...campaignPatch(values.campaignId, rule.campaignId)
  }
  const maxUses = orNull(values.maxUses)
  if (maxUses !== rule.maxUses) dto.maxUses = maxUses
  const perCustomer = orNull(values.perCustomerUses)
  if (perCustomer !== rule.perCustomerUses) dto.perCustomerUses = perCustomer
  return dto
}

/** Estado da tabela (servidor) em parâmetros da API: busca, estado, tipo e página. */
export function toCartRulesPageParams(query: {
  pageIndex: number
  pageSize: number
  columnFilters: { id: string; value: unknown }[]
  globalFilter?: string
}): GetCartRulesPageParams {
  const params: GetCartRulesPageParams = {
    page: query.pageIndex + 1,
    limit: query.pageSize
  }
  const search = query.globalFilter?.trim()
  if (search) params.q = search.slice(0, 80)
  const pick = (id: string) => {
    const value = query.columnFilters.find((entry) => entry.id === id)?.value
    return Array.isArray(value) ? value.map(String).find(Boolean) : undefined
  }
  const status = pick('status')
  if (status && (CART_RULE_STATUSES as readonly string[]).includes(status)) {
    params.status = status as CartRuleStatus
  }
  const kind = pick('kind')
  if (kind && (CART_RULE_KINDS as readonly string[]).includes(kind)) {
    params.kind = kind as CartRuleKind
  }
  return params
}

// ---------------------------------------------------------------------------
// Prévia aproximada (só para o formulário; o servidor é quem decide o desconto).
// Espelha a matemática básica dos três tipos em centavos inteiros.
// ---------------------------------------------------------------------------

export type ExampleLine = { price: string; quantity: string }

export type RulePreview = {
  subtotalCents: number
  discountCents: number
  totalCents: number
  /** Por que não houve desconto, quando não houve. */
  reason?: 'EMPTY' | 'MIN_TOTAL' | 'MIN_ITEMS' | 'NO_EFFECT' | 'INVALID'
}

const floorDiv = (a: number, b: number) => Math.floor(a / b)
const cents = (raw: string) => toHundredths(raw)

function result(
  subtotal: number,
  discount: number,
  reason?: RulePreview['reason']
): RulePreview {
  const d = Math.max(0, Math.min(discount, subtotal))
  return {
    subtotalCents: subtotal,
    discountCents: d,
    totalCents: subtotal - d,
    reason: d > 0 ? undefined : (reason ?? 'NO_EFFECT')
  }
}

type Unit = number

function expand(lines: ExampleLine[]): Unit[] {
  const units: Unit[] = []
  for (const line of lines) {
    const price = cents(line.price)
    const qty = Number(line.quantity)
    if (price === null || !Number.isInteger(qty) || qty < 1) continue
    for (let i = 0; i < qty; i++) units.push(price)
  }
  return units
}

/** Desconto da regra sobre um carrinho de exemplo (tipos ORDER_DISCOUNT e BUY_X_GET_Y). */
export function previewCart(
  values: CartRuleFormValues,
  lines: ExampleLine[]
): RulePreview {
  const units = expand(lines)
  const subtotal = units.reduce((s, c) => s + c, 0)
  if (units.length === 0) return result(0, 0, 'EMPTY')
  const minTotal = values.minOrderTotal.trim()
    ? cents(values.minOrderTotal)
    : null
  const minItems = values.minItems.trim() ? Number(values.minItems) : null
  if (minTotal !== null && subtotal < minTotal) {
    return result(subtotal, 0, 'MIN_TOTAL')
  }
  if (minItems !== null && units.length < minItems) {
    return result(subtotal, 0, 'MIN_ITEMS')
  }

  if (values.kind === 'ORDER_DISCOUNT') {
    let value = values.value
    if (values.tiersBy !== 'NONE' && values.tiers.length) {
      const have = values.tiersBy === 'ITEMS' ? units.length : subtotal
      const reached = values.tiers
        .map((tier) => ({
          min: values.tiersBy === 'ITEMS' ? Number(tier.min) : cents(tier.min),
          value: tier.value
        }))
        .filter((tier) => tier.min !== null && have >= (tier.min as number))
        .sort((a, b) => (a.min as number) - (b.min as number))
      if (reached.length === 0) return result(subtotal, 0, 'NO_EFFECT')
      value = reached[reached.length - 1].value
    }
    const v = cents(value)
    if (v === null || v <= 0) return result(subtotal, 0, 'INVALID')
    if (values.discountKind === 'AMOUNT') return result(subtotal, v)
    let discount = floorDiv(subtotal * v, 10000)
    const cap = values.maxDiscount.trim() ? cents(values.maxDiscount) : null
    if (cap !== null) discount = Math.min(discount, cap)
    return result(subtotal, discount)
  }

  if (values.kind === 'BUY_X_GET_Y') {
    const buy = Number(values.buy)
    const get = Number(values.get)
    const bps = cents(values.percentOff.trim() || '100')
    if (!(buy >= 1) || !(get >= 1) || bps === null) {
      return result(subtotal, 0, 'INVALID')
    }
    const sorted = [...units].sort((a, b) => b - a)
    const size = buy + get
    const groups = floorDiv(sorted.length, size)
    let discount = 0
    for (let g = 0; g < groups; g++) {
      for (let k = g * size + buy; k < (g + 1) * size; k++) {
        discount += floorDiv(sorted[k] * bps, 10000)
      }
    }
    return result(subtotal, discount)
  }
  return result(subtotal, 0, 'INVALID')
}

/** Um conjunto do combo: soma dos preços atuais das peças contra o preço do combo. */
export function previewBundle(
  values: CartRuleFormValues,
  priceOf: (modelId: string) => string | null
): RulePreview {
  const bundle = cents(values.bundlePrice)
  let subtotal = 0
  for (const item of values.bundleItems) {
    const price = item.productModelId ? priceOf(item.productModelId) : null
    const unit = price === null ? null : cents(price)
    const qty = Number(item.quantity)
    if (unit === null || !Number.isInteger(qty) || qty < 1) {
      return result(0, 0, 'INVALID')
    }
    subtotal += unit * qty
  }
  if (bundle === null || subtotal === 0) return result(subtotal, 0, 'INVALID')
  return result(subtotal, subtotal - bundle)
}
