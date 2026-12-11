/**
 * Amostra de PROMOÇÕES para desenvolvimento (projeto 2a).
 *
 * Roda ao fim do `seed:dev` (depois do catálogo, que publica os modelos) e
 * cobre os estados que a página Promoções e a vitrine mostram:
 *   - ATIVA: preço fixo (80% do preço base) em "Anel Ajustável Flor", com
 *     limite de 20 unidades e janela ao redor de agora;
 *   - AGENDADA: preço fixo em "Brinco Gota Cristal", começa daqui a 7 dias;
 *   - ENCERRADA: preço fixo em "Colar Ponto de Luz", janela já passada;
 *   - ATIVA percentual: 10% na categoria "Brincos", sem limite.
 *
 * Idempotente: cada promoção é achada pelo nome e recriada (os alvos saem em
 * cascata), então rodar duas vezes deixa o mesmo estado. As janelas são
 * relativas a "agora", em `timestamptz`.
 */
import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'

const DAY_MS = 24 * 60 * 60 * 1000

interface PromotionSample {
  name: string
  kind: 'FIXED_PRICE' | 'PERCENT_OFF'
  startOffsetDays: number
  endOffsetDays: number
  /** Nome do modelo (preço fixo) ou da categoria (percentual). */
  model?: string
  category?: string
  /** Preço fixo: fração do preço base. Percentual: o percentual. */
  fixedFraction?: number
  percent?: number
  unitLimit?: number
}

export function buildPromotionSample(): PromotionSample[] {
  return [
    {
      name: 'Natal do Anel Flor',
      kind: 'FIXED_PRICE',
      startOffsetDays: -2,
      endOffsetDays: 5,
      model: 'Anel Ajustável Flor',
      fixedFraction: 0.8,
      unitLimit: 20
    },
    {
      name: 'Pré-venda dos brincos de cristal',
      kind: 'FIXED_PRICE',
      startOffsetDays: 7,
      endOffsetDays: 14,
      model: 'Brinco Gota Cristal',
      fixedFraction: 0.85,
      unitLimit: 10
    },
    {
      name: 'Queima dos colares',
      kind: 'FIXED_PRICE',
      startOffsetDays: -20,
      endOffsetDays: -10,
      model: 'Colar Ponto de Luz',
      fixedFraction: 0.7,
      unitLimit: 5
    },
    {
      name: 'Semana dos brincos',
      kind: 'PERCENT_OFF',
      startOffsetDays: -1,
      endOffsetDays: 6,
      category: 'Brincos',
      percent: 10
    }
  ]
}

export async function seedPromotions(
  ds: DataSource,
  now: Date = new Date()
): Promise<{ promotions: number; skipped?: string }> {
  const admins: { id: string }[] = await ds.query(
    `SELECT id FROM users WHERE role = 'ADMIN' ORDER BY email LIMIT 1`
  )
  if (admins.length === 0) {
    return { promotions: 0, skipped: 'promoções: sem administradora' }
  }
  const createdBy = admins[0].id
  let created = 0

  for (const sample of buildPromotionSample()) {
    let modelId: string | null = null
    let categoryId: string | null = null
    let value: string
    if (sample.model) {
      const rows: { id: string; price: string }[] = await ds.query(
        `SELECT id, suggested_price AS price FROM product_models WHERE name = $1 LIMIT 1`,
        [sample.model]
      )
      if (rows.length === 0 || Number(rows[0].price) <= 0) continue
      modelId = rows[0].id
      value = (
        Math.floor(Number(rows[0].price) * (sample.fixedFraction ?? 1) * 100) /
        100
      ).toFixed(2)
    } else {
      const rows: { id: string }[] = await ds.query(
        `SELECT id FROM categories WHERE name = $1 LIMIT 1`,
        [sample.category]
      )
      if (rows.length === 0) continue
      categoryId = rows[0].id
      value = (sample.percent ?? 0).toFixed(2)
    }

    await ds.query(`DELETE FROM promotions WHERE name = $1`, [sample.name])
    const id = randomUUID()
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        id,
        sample.name,
        sample.kind,
        new Date(now.getTime() + sample.startOffsetDays * DAY_MS),
        new Date(now.getTime() + sample.endOffsetDays * DAY_MS),
        createdBy
      ]
    )
    await ds.query(
      `INSERT INTO promotion_targets
         (id, promotion_id, product_model_id, category_id, value, unit_limit)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), id, modelId, categoryId, value, sample.unitLimit ?? null]
    )
    created++
  }
  return { promotions: created }
}
