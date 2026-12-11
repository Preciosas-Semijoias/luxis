import { BadRequestException } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CatalogQueryRepository } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import {
  type BundleParams,
  type BuyXGetYParams,
  CartRuleKind,
  type CartRuleParams,
  type CartRuleScope,
  type OrderDiscountParams,
  type OrderDiscountTier
} from '@/modules/cart-rule/domain/cart-rule.types'
import type {
  CartRuleAdminRepository,
  CartRuleWrite
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { toCents } from '@/modules/cart-rule/domain/services/money'

export const CART_RULE_NAME_MAX = 120
export const MAX_USES_LIMIT = 1_000_000
const MAX_LIST = 200
const MAX_TIERS = 20
const MAX_BUNDLE_ITEMS = 20
const MAX_FACTOR = 1000
const MAX_MIN_ITEMS = 100_000
const MAX_PRIORITY = 10_000

/** Até 10 dígitos inteiros e 2 casas: cabe em `numeric(12,2)`. */
const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/
const CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const bad = (msg: string): never => {
  throw new BadRequestException(msg)
}

export interface RuleInput {
  name: string
  kind: CartRuleKind
  /** `undefined`/`null` = regra automática. Vazio é inválido. */
  code?: string | null
  startsAt: Date
  endsAt: Date
  scope: { models?: string[]; categories?: string[]; all?: boolean }
  excludePromoted?: boolean
  stackable?: boolean
  priority?: number
  maxUses?: number | null
  perCustomerUses?: number | null
  firstPurchaseOnly?: boolean
  minOrderTotal?: string | null
  minItems?: number | null
  params: unknown
  customerIds?: string[]
}

export interface RuleDeps {
  catalog: Pick<CatalogQueryRepository, 'findPricesByModelIds'>
  admin: Pick<
    CartRuleAdminRepository,
    'findExistingCategoryIds' | 'findExistingCustomerIds'
  >
}

const isDate = (d: unknown): d is Date =>
  d instanceof Date && !Number.isNaN(d.getTime())

export function assertWindow(startsAt: Date, endsAt: Date): void {
  if (!isDate(startsAt)) bad('Data de início inválida.')
  if (!isDate(endsAt)) bad('Data de término inválida.')
  if (!(endsAt.getTime() > startsAt.getTime()))
    bad('A data de término deve ser depois da data de início.')
}

export function normalizeName(name: unknown): string {
  const n = typeof name === 'string' ? name.trim() : ''
  if (n.length === 0) bad('O nome é obrigatório.')
  if (n.length > CART_RULE_NAME_MAX)
    bad(`O nome pode ter no máximo ${CART_RULE_NAME_MAX} caracteres.`)
  return n
}

/** Trim + maiúsculas; `undefined`/`null` = sem código; vazio ou fora do padrão é 400. */
export function normalizeCode(code: unknown): string | null {
  if (code === undefined || code === null) return null
  const c = typeof code === 'string' ? code.trim().toUpperCase() : ''
  if (!CODE_PATTERN.test(c))
    bad(
      'O código deve ter de 3 a 32 caracteres (letras A-Z, números, "_" ou "-").'
    )
  return c
}

export function assertMaxUses(v: number | null | undefined): number | null {
  if (v === undefined || v === null) return null
  if (!(Number.isInteger(v) && v >= 1 && v <= MAX_USES_LIMIT))
    bad(`O limite de usos deve ser um inteiro entre 1 e ${MAX_USES_LIMIT}.`)
  return v
}

export function assertPerCustomerUses(
  v: number | null | undefined
): number | null {
  if (v === undefined || v === null) return null
  if (!(Number.isInteger(v) && v >= 1 && v <= MAX_USES_LIMIT))
    bad(`O limite por cliente deve ser um inteiro entre 1 e ${MAX_USES_LIMIT}.`)
  return v
}

function money(value: unknown, label: string): string {
  if (typeof value !== 'string' || !MONEY_PATTERN.test(value.trim()))
    bad(
      `${label} inválido: informe um valor positivo com até 2 casas decimais (e no máximo 10 dígitos inteiros).`
    )
  const v = (value as string).trim()
  if (!(Number(v) > 0)) bad(`${label} deve ser maior que zero.`)
  return Number(v).toFixed(2)
}

/** Percentual com 2 casas; `maxInclusive` define se 100 vale. */
function percent(value: unknown, maxInclusive: boolean): string {
  const v = money(value, 'O percentual')
  if (maxInclusive ? Number(v) > 100 : Number(v) >= 100)
    bad(
      maxInclusive
        ? 'O percentual deve ser no máximo 100.'
        : 'O percentual deve ser menor que 100 (100% zeraria o pedido).'
    )
  return v
}

function intIn(value: unknown, min: number, max: number, msg: string): number {
  if (!(typeof value === 'number' && Number.isInteger(value))) return bad(msg)
  if (value < min || value > max) return bad(msg)
  return value
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function onlyKeys(o: Record<string, unknown>, allowed: string[]): void {
  const extra = Object.keys(o).filter((k) => !allowed.includes(k))
  if (extra.length > 0)
    bad(`Parâmetro desconhecido para este tipo de regra: ${extra[0]}.`)
}

function orderDiscountParams(
  raw: Record<string, unknown>
): OrderDiscountParams {
  onlyKeys(raw, ['discountKind', 'value', 'maxDiscount', 'tiers'])
  const kind = raw.discountKind
  if (kind !== 'PERCENT' && kind !== 'AMOUNT')
    bad(
      'Tipo de desconto inválido: use PERCENT (percentual) ou AMOUNT (em reais).'
    )
  const discountKind = kind as 'PERCENT' | 'AMOUNT'
  const value =
    discountKind === 'PERCENT'
      ? percent(raw.value, false)
      : money(raw.value, 'O valor do desconto')
  const out: OrderDiscountParams = { discountKind, value }
  if (raw.maxDiscount !== undefined && raw.maxDiscount !== null) {
    if (discountKind !== 'PERCENT')
      bad('O teto de desconto só vale para desconto percentual.')
    out.maxDiscount = money(raw.maxDiscount, 'O teto de desconto')
  }
  if (raw.tiers !== undefined && raw.tiers !== null) {
    if (!Array.isArray(raw.tiers) || raw.tiers.length === 0)
      bad('Informe ao menos uma faixa ou deixe as faixas de fora.')
    const list = raw.tiers as unknown[]
    if (list.length > MAX_TIERS) bad(`No máximo ${MAX_TIERS} faixas.`)
    const tiers: OrderDiscountTier[] = list.map((t) => {
      if (!isObj(t)) return bad('Faixa inválida.')
      onlyKeys(t, ['by', 'min', 'value'])
      if (t.by !== 'ITEMS' && t.by !== 'TOTAL')
        bad('Faixa inválida: use ITEMS (por peças) ou TOTAL (por valor).')
      const by = t.by as 'ITEMS' | 'TOTAL'
      let min: string
      if (by === 'ITEMS') {
        if (typeof t.min !== 'string' || !/^\d{1,6}$/.test(t.min.trim()))
          return bad(
            'O mínimo de peças da faixa deve ser um inteiro maior que zero.'
          )
        const n = Number(t.min.trim())
        if (n < 1 || n > MAX_MIN_ITEMS)
          return bad(
            'O mínimo de peças da faixa deve ser um inteiro maior que zero.'
          )
        min = String(n)
      } else {
        min = money(t.min, 'O valor mínimo da faixa')
      }
      const value =
        discountKind === 'PERCENT'
          ? percent(t.value, false)
          : money(t.value, 'O valor da faixa')
      return { by, min, value }
    })
    if (new Set(tiers.map((t) => t.by)).size > 1)
      bad(
        'As faixas devem usar o mesmo critério (todas por peças ou todas por total).'
      )
    const mins = tiers.map((t) =>
      t.by === 'TOTAL' ? toCents(t.min) : Number(t.min)
    )
    for (let i = 1; i < mins.length; i++)
      if (!(mins[i] > mins[i - 1]))
        bad('O mínimo das faixas deve ser estritamente crescente.')
    out.tiers = tiers
  }
  return out
}

function buyXGetYParams(raw: Record<string, unknown>): BuyXGetYParams {
  onlyKeys(raw, ['buy', 'get', 'percentOff'])
  const buy = intIn(
    raw.buy,
    1,
    MAX_FACTOR,
    `Compre (X) deve ser um inteiro maior que zero (no máximo ${MAX_FACTOR}).`
  )
  const get = intIn(
    raw.get,
    1,
    MAX_FACTOR,
    `Leve (Y) deve ser um inteiro maior que zero (no máximo ${MAX_FACTOR}).`
  )
  const percentOff =
    raw.percentOff === undefined || raw.percentOff === null
      ? '100.00'
      : percent(raw.percentOff, true)
  return { buy, get, percentOff }
}

function bundleShape(raw: Record<string, unknown>): BundleParams {
  onlyKeys(raw, ['items', 'bundlePrice'])
  if (!Array.isArray(raw.items) || raw.items.length === 0)
    bad('Informe os itens do combo.')
  const list = raw.items as unknown[]
  if (list.length > MAX_BUNDLE_ITEMS)
    bad(`No máximo ${MAX_BUNDLE_ITEMS} itens no combo.`)
  const items = list.map((it) => {
    if (!isObj(it)) return bad('Item do combo inválido.')
    onlyKeys(it, ['productModelId', 'quantity'])
    if (
      typeof it.productModelId !== 'string' ||
      !UUID_PATTERN.test(it.productModelId)
    )
      bad('O id da peça do combo é inválido.')
    const quantity = intIn(
      it.quantity,
      1,
      MAX_FACTOR,
      `A quantidade de cada item do combo deve ser um inteiro entre 1 e ${MAX_FACTOR}.`
    )
    return { productModelId: it.productModelId as UUID, quantity }
  })
  if (new Set(items.map((i) => i.productModelId)).size !== items.length)
    bad('Peça repetida no combo: some as quantidades em um único item.')
  if (items.reduce((s, i) => s + i.quantity, 0) < 2)
    bad('O combo precisa de ao menos duas unidades no total.')
  return { items, bundlePrice: money(raw.bundlePrice, 'O preço do combo') }
}

/** Validação sem banco: formato e limites dos parâmetros do tipo. */
export function normalizeParamsShape(
  kind: CartRuleKind,
  params: unknown
): CartRuleParams {
  if (!isObj(params)) return bad('Informe os parâmetros da regra.')
  switch (kind) {
    case CartRuleKind.ORDER_DISCOUNT:
      return orderDiscountParams(params)
    case CartRuleKind.BUY_X_GET_Y:
      return buyXGetYParams(params)
    case CartRuleKind.BUNDLE:
      return bundleShape(params)
    default:
      return bad('Tipo de regra inválido.')
  }
}

export function assertKind(kind: unknown): CartRuleKind {
  if (!Object.values(CartRuleKind).includes(kind as CartRuleKind))
    bad('Tipo de regra inválido.')
  return kind as CartRuleKind
}

function uniqueUuids(list: unknown, label: string, what: string): UUID[] {
  if (list === undefined || list === null) return []
  if (!Array.isArray(list)) return bad(`${label} inválida.`)
  if (list.length > MAX_LIST) bad(`No máximo ${MAX_LIST} ${what}.`)
  const ids = list.map((i) => {
    if (typeof i !== 'string' || !UUID_PATTERN.test(i))
      return bad(`${label} inválida.`)
    return i as UUID
  })
  if (new Set(ids).size !== ids.length) bad(`${label} repetida na lista.`)
  return ids
}

/** Escopo sem banco: catálogo todo domina (listas zeradas); precisa de ao menos um. */
export function normalizeScopeShape(scope: unknown): CartRuleScope {
  if (!isObj(scope)) return bad('Informe o escopo da regra.')
  const models = uniqueUuids(scope.models, 'Peça', 'peças no escopo')
  const categories = uniqueUuids(
    scope.categories,
    'Categoria',
    'categorias no escopo'
  )
  if (scope.all !== undefined && typeof scope.all !== 'boolean')
    bad('Escopo inválido.')
  const all = scope.all === true
  if (all) return { models: [], categories: [], all: true }
  if (models.length === 0 && categories.length === 0)
    bad('Informe o escopo da regra: peças, categorias ou o catálogo todo.')
  return { models, categories, all: false }
}

export function normalizeOptionalMoney(
  v: unknown,
  label: string
): string | null {
  if (v === undefined || v === null) return null
  return money(v, label)
}

export function normalizeMinItems(v: unknown): number | null {
  if (v === undefined || v === null) return null
  return intIn(
    v,
    1,
    MAX_MIN_ITEMS,
    `O mínimo de peças deve ser um inteiro entre 1 e ${MAX_MIN_ITEMS}.`
  )
}

export function normalizePriority(v: unknown): number {
  if (v === undefined || v === null) return 100
  return intIn(
    v,
    0,
    MAX_PRIORITY,
    `A prioridade deve ser um inteiro entre 0 e ${MAX_PRIORITY}.`
  )
}

function bool(v: unknown, label: string, fallback: boolean): boolean {
  if (v === undefined || v === null) return fallback
  if (typeof v !== 'boolean') return bad(`${label} inválido.`)
  return v
}

export const normalizeStackable = (v: unknown) => bool(v, 'Somável', true)
export const normalizeExcludePromoted = (v: unknown) =>
  bool(v, 'Excluir promovidas', false)
export const normalizeFirstPurchaseOnly = (v: unknown) =>
  bool(v, 'Primeira compra', false)

export function normalizeCustomerShape(list: unknown): UUID[] {
  return uniqueUuids(list, 'Cliente', 'clientes exclusivas')
}

type ModelPrices = Map<
  string,
  { suggestedPrice: string | number; categoryId: UUID }
>

/** Preços atuais das peças do escopo e do combo (uma consulta); 400 se alguma não existe. */
async function loadModelPrices(
  scope: CartRuleScope,
  bundle: BundleParams | null,
  catalog: RuleDeps['catalog']
): Promise<ModelPrices> {
  const modelIds = [
    ...new Set([
      ...scope.models,
      ...(bundle?.items.map((i) => i.productModelId) ?? [])
    ])
  ]
  const prices = new Map(
    (modelIds.length > 0
      ? await catalog.findPricesByModelIds(modelIds)
      : []
    ).map((r) => [r.modelId as string, r] as const)
  ) as ModelPrices
  if (modelIds.some((id) => !prices.has(id))) bad('Peça não encontrada.')
  return prices
}

/** Regras cruzadas do combo (sem banco): preço abaixo da soma e peças cobertas pelo escopo. */
function assertBundleRules(
  bundle: BundleParams | null,
  scope: CartRuleScope,
  prices: ModelPrices
): void {
  if (!bundle) return
  const sum = bundle.items.reduce(
    (s, i) =>
      s +
      toCents(Number(prices.get(i.productModelId)?.suggestedPrice).toFixed(2)) *
        i.quantity,
    0
  )
  if (!(toCents(bundle.bundlePrice) < sum))
    bad(
      `O preço do combo deve ser menor que a soma dos preços atuais das peças (R$ ${(sum / 100).toFixed(2)}).`
    )
  const covered = bundle.items.every((i) => {
    const row = prices.get(i.productModelId)
    return (
      scope.all ||
      scope.models.includes(i.productModelId) ||
      (row !== undefined && scope.categories.includes(row.categoryId))
    )
  })
  if (!covered) bad('O escopo da regra precisa cobrir todas as peças do combo.')
}

/**
 * Regras cruzadas (tipo x parâmetros x escopo) sobre o estado FINAL de uma
 * regra já normalizada. É a mesma checagem de `normalizeRule`; a edição a
 * repete sob o lock da linha, com o estado mesclado (linha atual + patch).
 */
export async function assertCrossRules(
  state: { kind: CartRuleKind; scope: CartRuleScope; params: CartRuleParams },
  catalog: RuleDeps['catalog']
): Promise<void> {
  const bundle =
    state.kind === CartRuleKind.BUNDLE ? (state.params as BundleParams) : null
  assertBundleRules(
    bundle,
    state.scope,
    await loadModelPrices(state.scope, bundle, catalog)
  )
}

/**
 * Regras da spec para criar uma regra ou revalidar uma que ainda não começou.
 * Responde 400 em pt-BR; devolve os campos normalizados prontos para gravar.
 */
export async function normalizeRule(
  input: RuleInput,
  deps: RuleDeps
): Promise<CartRuleWrite> {
  const name = normalizeName(input.name)
  const kind = assertKind(input.kind)
  const code = normalizeCode(input.code)
  assertWindow(input.startsAt, input.endsAt)
  const scope = normalizeScopeShape(input.scope)
  const params = normalizeParamsShape(kind, input.params)
  const maxUses = assertMaxUses(input.maxUses)
  // padrão da spec: cupom vale 1 uso por cliente quando o campo é omitido;
  // `null` explícito é "sem limite" (a edição repassa o valor atual, nunca omite)
  const perCustomerUses =
    input.perCustomerUses === undefined && code !== null
      ? 1
      : assertPerCustomerUses(input.perCustomerUses)
  const minOrderTotal = normalizeOptionalMoney(
    input.minOrderTotal,
    'O valor mínimo do pedido'
  )
  const minItems = normalizeMinItems(input.minItems)
  const priority = normalizePriority(input.priority)
  const stackable = normalizeStackable(input.stackable)
  const excludePromoted = normalizeExcludePromoted(input.excludePromoted)
  const firstPurchaseOnly = normalizeFirstPurchaseOnly(input.firstPurchaseOnly)
  const customerIds = normalizeCustomerShape(input.customerIds)

  // Existência (banco): peças do escopo e do combo numa consulta só.
  const bundle = kind === CartRuleKind.BUNDLE ? (params as BundleParams) : null
  const prices = await loadModelPrices(scope, bundle, deps.catalog)
  if (scope.categories.length > 0) {
    const known = new Set(
      await deps.admin.findExistingCategoryIds(scope.categories)
    )
    if (scope.categories.some((id) => !known.has(id)))
      bad('Categoria não encontrada.')
  }
  if (customerIds.length > 0) {
    const known = new Set(await deps.admin.findExistingCustomerIds(customerIds))
    if (customerIds.some((id) => !known.has(id))) bad('Cliente não encontrada.')
  }
  assertBundleRules(bundle, scope, prices)

  return {
    name,
    kind,
    code,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    scope,
    excludePromoted,
    stackable,
    priority,
    maxUses,
    perCustomerUses,
    firstPurchaseOnly,
    minOrderTotal,
    minItems,
    params,
    customerIds
  }
}
