import { BadRequestException } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CatalogQueryRepository } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { PromotionKind } from '@/modules/promotion/domain/promotion.types'
import type {
  PromotionAdminRepository,
  PromotionTargetWrite
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'

export interface TargetInput {
  id?: string
  productModelId?: string | null
  categoryId?: string | null
  value: string
  unitLimit?: number | null
}

/** Até 10 dígitos inteiros: cabe em `numeric(12,2)`. */
const VALUE_PATTERN = /^\d{1,10}(\.\d{1,2})?$/

/** Teto do limite de unidades (a coluna é `integer`). */
export const MAX_UNIT_LIMIT = 1_000_000

export function assertWindow(startsAt: Date, endsAt: Date): void {
  if (!(endsAt.getTime() > startsAt.getTime())) {
    throw new BadRequestException(
      'A data de término deve ser depois da data de início.'
    )
  }
}

/** Limite de unidades: inteiro maior que zero (ou nulo = sem limite). */
export function assertUnitLimit(limit: number | null): void {
  if (limit !== null && !(Number.isInteger(limit) && limit > 0)) {
    throw new BadRequestException(
      'O limite de unidades deve ser um inteiro maior que zero.'
    )
  }
  if (limit !== null && limit > MAX_UNIT_LIMIT) {
    throw new BadRequestException(
      `O limite de unidades pode ser no máximo ${MAX_UNIT_LIMIT}.`
    )
  }
}

const scopeKey = (t: {
  productModelId: string | null
  categoryId: string | null
}) =>
  t.productModelId
    ? `m:${t.productModelId}`
    : t.categoryId
      ? `c:${t.categoryId}`
      : 'all'

/**
 * Regras da spec para os alvos de uma promoção que está sendo criada ou ainda
 * não começou: preço fixo só por peça e abaixo do preço base atual, limite só
 * por peça, percentual de 0 a 100 (ambos exclusive), sem alvo repetido, peça e
 * categoria existentes. Responde 400 em pt-BR; devolve os alvos normalizados
 * (valor com 2 casas, escopo nulo explícito, `id` preservado).
 */
export async function normalizeTargets(
  kind: PromotionKind,
  inputs: TargetInput[],
  catalog: Pick<CatalogQueryRepository, 'findPricesByModelIds'>,
  admin: Pick<PromotionAdminRepository, 'findExistingCategoryIds'>
): Promise<PromotionTargetWrite[]> {
  if (inputs.length === 0) {
    throw new BadRequestException('Informe ao menos um alvo para a promoção.')
  }
  const targets = inputs.map((t) => ({
    id: t.id as UUID | undefined,
    productModelId: (t.productModelId ?? null) as UUID | null,
    categoryId: (t.categoryId ?? null) as UUID | null,
    value: t.value,
    unitLimit: t.unitLimit ?? null
  }))

  for (const t of targets) {
    if (t.productModelId && t.categoryId) {
      throw new BadRequestException(
        'Cada alvo vale para um modelo ou uma categoria, não para os dois.'
      )
    }
    if (typeof t.value !== 'string' || !VALUE_PATTERN.test(t.value.trim())) {
      throw new BadRequestException(
        'Valor inválido: use número positivo com até 2 casas decimais.'
      )
    }
    const value = Number(t.value)
    if (!(value > 0)) {
      throw new BadRequestException('O valor deve ser maior que zero.')
    }
    if (kind === PromotionKind.FIXED_PRICE && !t.productModelId) {
      throw new BadRequestException(
        'Preço fixo só vale para um modelo: escolha um modelo, ou use desconto percentual para categoria e catálogo todo.'
      )
    }
    if (kind === PromotionKind.PERCENT_OFF && value >= 100) {
      throw new BadRequestException(
        'O percentual deve ser menor que 100 (100% deixaria o preço em zero).'
      )
    }
    if (t.unitLimit !== null && !t.productModelId) {
      throw new BadRequestException(
        'O limite de unidades só vale para alvo por modelo.'
      )
    }
    assertUnitLimit(t.unitLimit)
  }

  const seen = new Set<string>()
  for (const t of targets) {
    const key = scopeKey(t)
    if (seen.has(key)) {
      throw new BadRequestException(
        'Alvo repetido: cada modelo, categoria ou o catálogo todo só pode aparecer uma vez.'
      )
    }
    seen.add(key)
  }

  const modelIds = [
    ...new Set(
      targets.flatMap((t) => (t.productModelId ? [t.productModelId] : []))
    )
  ]
  const prices = new Map(
    (await catalog.findPricesByModelIds(modelIds)).map((r) => [
      r.modelId,
      Number(r.suggestedPrice)
    ])
  )
  for (const t of targets) {
    if (!t.productModelId) continue
    const base = prices.get(t.productModelId)
    if (base === undefined) {
      throw new BadRequestException('Peça não encontrada.')
    }
    if (kind === PromotionKind.FIXED_PRICE && !(Number(t.value) < base)) {
      throw new BadRequestException(
        `O preço fixo deve ser menor que o preço atual da peça (R$ ${base.toFixed(2)}).`
      )
    }
  }
  const categoryIds = [
    ...new Set(targets.flatMap((t) => (t.categoryId ? [t.categoryId] : [])))
  ]
  if (categoryIds.length > 0) {
    const known = new Set(await admin.findExistingCategoryIds(categoryIds))
    if (categoryIds.some((id) => !known.has(id))) {
      throw new BadRequestException('Categoria não encontrada.')
    }
  }

  return targets.map((t) => ({
    ...(t.id ? { id: t.id } : {}),
    productModelId: t.productModelId,
    categoryId: t.categoryId,
    value: Number(t.value).toFixed(2),
    unitLimit: t.unitLimit
  }))
}
