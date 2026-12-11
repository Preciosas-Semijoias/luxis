/**
 * Amostra de REGRAS DE CARRINHO para desenvolvimento (projeto 2b).
 *
 * Roda ao fim do `seed:dev`, depois do catálogo e das promoções, e cobre o que
 * a aba "Regras e cupons" e o carrinho do site mostram:
 *   - cupom ATIVO e limitado: `NATAL10` (10% até R$ 30, 300 usos, 1 por cliente);
 *   - regra automática por faixa: 3 peças 10%, 5 peças 15%;
 *   - "compre 2 leve 1" (a terceira peça com 100%) em "Brincos";
 *   - combo de dois modelos a preço fixo abaixo da soma;
 *   - cupom de primeira compra: `BEMVINDA15` (15%, 1 por cliente);
 *   - regra ENCERRADA (janela já passada) e cupom AGENDADO (começa em 7 dias).
 *
 * Idempotente: cada regra é achada pelo nome e recriada (com os resgates dela,
 * só existem em dev), então rodar duas vezes deixa o mesmo estado. As janelas
 * são relativas a "agora", em `timestamptz`.
 */
import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'

const DAY_MS = 24 * 60 * 60 * 1000

export interface CartRuleSample {
  name: string
  kind: 'ORDER_DISCOUNT' | 'BUY_X_GET_Y' | 'BUNDLE'
  code: string | null
  startOffsetDays: number
  endOffsetDays: number
  /** Nomes de categorias do escopo; vazio e sem `models` = catálogo todo. */
  categories?: string[]
  models?: string[]
  stackable: boolean
  priority: number
  maxUses?: number
  perCustomerUses?: number
  firstPurchaseOnly?: boolean
  /** Parâmetros por tipo; no combo, `bundleModels` e `bundleFraction` viram `items` e `bundlePrice`. */
  params: Record<string, unknown>
  bundleModels?: string[]
  bundleFraction?: number
}

export function buildCartRuleSample(): CartRuleSample[] {
  return [
    {
      name: 'Natal 10%',
      kind: 'ORDER_DISCOUNT',
      code: 'NATAL10',
      startOffsetDays: -2,
      endOffsetDays: 20,
      stackable: true,
      priority: 100,
      maxUses: 300,
      perCustomerUses: 1,
      params: { discountKind: 'PERCENT', value: '10.00', maxDiscount: '30.00' }
    },
    {
      name: 'Mais peças, mais desconto',
      kind: 'ORDER_DISCOUNT',
      code: null,
      startOffsetDays: -5,
      endOffsetDays: 25,
      stackable: true,
      priority: 100,
      params: {
        discountKind: 'PERCENT',
        value: '10.00',
        tiers: [
          { by: 'ITEMS', min: '3', value: '10.00' },
          { by: 'ITEMS', min: '5', value: '15.00' }
        ]
      }
    },
    {
      name: 'Compre 2 brincos, leve 1',
      kind: 'BUY_X_GET_Y',
      code: null,
      startOffsetDays: -1,
      endOffsetDays: 14,
      categories: ['Brincos'],
      stackable: true,
      priority: 90,
      params: { buy: 2, get: 1, percentOff: '100.00' }
    },
    {
      name: 'Combo argola e colar',
      kind: 'BUNDLE',
      code: null,
      startOffsetDays: -1,
      endOffsetDays: 30,
      stackable: true,
      priority: 80,
      params: {},
      bundleModels: ['Brinco Argola Dourada', 'Colar Ponto de Luz'],
      bundleFraction: 0.85
    },
    {
      name: 'Primeira compra 15%',
      kind: 'ORDER_DISCOUNT',
      code: 'BEMVINDA15',
      startOffsetDays: -10,
      endOffsetDays: 60,
      stackable: true,
      priority: 100,
      perCustomerUses: 1,
      firstPurchaseOnly: true,
      params: { discountKind: 'PERCENT', value: '15.00' }
    },
    {
      name: 'Queima de outubro',
      kind: 'ORDER_DISCOUNT',
      code: 'OUTUBRO20',
      startOffsetDays: -40,
      endOffsetDays: -10,
      stackable: true,
      priority: 100,
      params: { discountKind: 'PERCENT', value: '20.00' }
    },
    {
      name: 'Pré-lançamento de janeiro',
      kind: 'ORDER_DISCOUNT',
      code: 'JANEIRO10',
      startOffsetDays: 7,
      endOffsetDays: 21,
      stackable: false,
      priority: 100,
      maxUses: 100,
      params: { discountKind: 'AMOUNT', value: '25.00' }
    }
  ]
}

async function firstId(
  ds: DataSource,
  sql: string,
  arg: string
): Promise<string | null> {
  const rows: { id: string }[] = await ds.query(sql, [arg])
  return rows[0]?.id ?? null
}

export async function seedCartRules(
  ds: DataSource,
  now: Date = new Date()
): Promise<{ rules: number; skipped?: string }> {
  const admins: { id: string }[] = await ds.query(
    `SELECT id FROM users WHERE role = 'ADMIN' ORDER BY email LIMIT 1`
  )
  if (admins.length === 0) {
    return { rules: 0, skipped: 'regras de carrinho: sem administradora' }
  }
  const createdBy = admins[0].id
  let created = 0

  for (const sample of buildCartRuleSample()) {
    const scope: { all: boolean; models: string[]; categories: string[] } = {
      all: false,
      models: [],
      categories: []
    }
    let params = sample.params
    let missing = false
    for (const name of sample.categories ?? []) {
      const id = await firstId(
        ds,
        `SELECT id FROM categories WHERE name = $1 LIMIT 1`,
        name
      )
      if (id) scope.categories.push(id)
      else missing = true
    }
    if (!sample.categories?.length && !sample.models?.length) scope.all = true
    if (sample.bundleModels) {
      const items: { productModelId: string; quantity: number }[] = []
      let sumCents = 0
      for (const name of sample.bundleModels) {
        const rows: { id: string; price: string }[] = await ds.query(
          `SELECT id, suggested_price AS price FROM product_models WHERE name = $1 LIMIT 1`,
          [name]
        )
        if (rows.length === 0 || Number(rows[0].price) <= 0) {
          missing = true
          break
        }
        items.push({ productModelId: rows[0].id, quantity: 1 })
        sumCents += Math.round(Number(rows[0].price) * 100)
      }
      if (!missing) {
        const priceCents = Math.floor(sumCents * (sample.bundleFraction ?? 1))
        params = { items, bundlePrice: (priceCents / 100).toFixed(2) }
      }
    }
    if (missing) continue

    await ds.query(
      `DELETE FROM cart_rule_redemptions WHERE rule_id IN
         (SELECT id FROM cart_rules WHERE name = $1 OR UPPER(code) = UPPER($2))`,
      [sample.name, sample.code ?? '']
    )
    await ds.query(
      `DELETE FROM cart_rules WHERE name = $1 OR UPPER(code) = UPPER($2)`,
      [sample.name, sample.code ?? '']
    )
    await ds.query(
      `INSERT INTO cart_rules
         (id, name, kind, code, starts_at, ends_at, scope, stackable, priority,
          max_uses, per_customer_uses, first_purchase_only, params, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        randomUUID(),
        sample.name,
        sample.kind,
        sample.code,
        new Date(now.getTime() + sample.startOffsetDays * DAY_MS),
        new Date(now.getTime() + sample.endOffsetDays * DAY_MS),
        JSON.stringify(scope),
        sample.stackable,
        sample.priority,
        sample.maxUses ?? null,
        sample.perCustomerUses ?? null,
        sample.firstPurchaseOnly ?? false,
        JSON.stringify(params),
        createdBy
      ]
    )
    created++
  }
  return { rules: created }
}
