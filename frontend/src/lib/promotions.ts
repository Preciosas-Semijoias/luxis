/** Regras de promoções no front (espelham o módulo `promotion` do backend). */
import { format } from 'date-fns'
import { campaignPatch } from '@/lib/campaigns'
import type {
  CreatePromotionDto,
  GetPromotionsPageParams,
  PromotionDraftDto,
  PromotionDto,
  PromotionTargetInputDto,
  UpdatePromotionDto,
  UpdatePromotionTargetDto
} from '@/api/model'

export type PromotionKind = 'FIXED_PRICE' | 'PERCENT_OFF'
export type PromotionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'EXHAUSTED'
export type TargetScope = 'MODEL' | 'CATEGORY' | 'ALL'

export const PROMOTION_STATUSES: readonly PromotionStatus[] = [
  'SCHEDULED',
  'ACTIVE',
  'ENDED',
  'EXHAUSTED'
]

/** Cores dos chips de estado (mesmos tokens de badge das outras telas). */
export const promotionStatusClass: Record<PromotionStatus, string> = {
  SCHEDULED: 'bg-badge-1 text-badge-text-1',
  ACTIVE: 'bg-badge-4 text-badge-text-4',
  ENDED: 'bg-badge-3 text-badge-text-3',
  EXHAUSTED: 'bg-badge-5 text-badge-text-5'
}

/** "12,5" ou "12.50" em centésimos (1250); `null` se não for um número com até 2 casas. */
export function toHundredths(raw: string | number | null | undefined) {
  const text = String(raw ?? '')
    .trim()
    .replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const [whole, frac = ''] = text.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

function fromHundredths(value: number) {
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`
}

/** Normaliza para duas casas com ponto ("160,5" vira "160.50"); texto inválido volta como veio. */
export function normalizeDecimal(raw: string) {
  const parsed = toHundredths(raw)
  return parsed === null ? raw.trim() : fromHundredths(parsed)
}

/**
 * Preço final de um modelo sob a promoção, com a regra do servidor: preço fixo
 * ou percentual (desconto arredondado para baixo em centavos); o final nunca
 * passa do base e só vale se > 0. `null` = a promoção não muda o preço.
 */
export function finalPrice(
  kind: PromotionKind,
  value: string,
  basePrice: string | number
): string | null {
  const v = toHundredths(value)
  const base = toHundredths(basePrice)
  if (v === null || base === null || v <= 0 || base <= 0) return null
  if (kind === 'FIXED_PRICE') return v >= base ? null : fromHundredths(v)
  if (v > 10000) return null
  const price = base - Math.floor((base * v) / 10000)
  return price <= 0 || price >= base ? null : fromHundredths(price)
}

/**
 * O que a edição trava: depois do início, alvo, valor e início (`structure`);
 * encerrada à mão, tudo menos o nome (`all`).
 */
export function editLocks(promotion: PromotionDto, now: Date = new Date()) {
  const all = promotion.endedAt !== null
  return {
    structure: all || new Date(promotion.startsAt).getTime() <= now.getTime(),
    all
  }
}

export type TargetValues = {
  id?: string
  scope: TargetScope
  productModelId: string
  categoryId: string
  value: string
  unitLimit: string
}

export type PromotionFormValues = {
  name: string
  kind: PromotionKind
  /** `datetime-local` (hora local, "AAAA-MM-DDTHH:mm"). */
  startsAt: string
  endsAt: string
  /** Campanha ligada; vazio = nenhuma. */
  campaignId: string
  targets: TargetValues[]
}

export function emptyTarget(): TargetValues {
  return {
    scope: 'MODEL',
    productModelId: '',
    categoryId: '',
    value: '',
    unitLimit: ''
  }
}

export const emptyPromotionValues = (): PromotionFormValues => ({
  name: '',
  kind: 'FIXED_PRICE',
  startsAt: '',
  endsAt: '',
  campaignId: '',
  targets: [emptyTarget()]
})

const toLocalInput = (iso: string | null) =>
  iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : ''
const toIso = (local: string) => new Date(local).toISOString()

function scopeOf(target: {
  productModelId: string | null
  categoryId: string | null
}): TargetScope {
  if (target.productModelId) return 'MODEL'
  return target.categoryId ? 'CATEGORY' : 'ALL'
}

export function promotionToValues(
  promotion: PromotionDto
): PromotionFormValues {
  return {
    name: promotion.name,
    kind: promotion.kind,
    startsAt: toLocalInput(promotion.startsAt),
    endsAt: toLocalInput(promotion.endsAt),
    campaignId: promotion.campaignId ?? '',
    targets: promotion.targets.map((target) => ({
      id: target.id,
      scope: scopeOf(target),
      productModelId: target.productModelId ?? '',
      categoryId: target.categoryId ?? '',
      value: target.value,
      unitLimit: target.unitLimit === null ? '' : String(target.unitLimit)
    }))
  }
}

/** O rascunho de "Duplicar" não está salvo: abre o formulário preenchido e salva por criação. */
export function draftToValues(draft: PromotionDraftDto): PromotionFormValues {
  return {
    name: draft.name,
    kind: draft.kind,
    startsAt: toLocalInput(draft.startsAt),
    endsAt: toLocalInput(draft.endsAt),
    campaignId: '',
    targets: draft.targets.length
      ? draft.targets.map((target) => ({
          scope: scopeOf(target),
          productModelId: target.productModelId ?? '',
          categoryId: target.categoryId ?? '',
          value: target.value,
          unitLimit: target.unitLimit === null ? '' : String(target.unitLimit)
        }))
      : [emptyTarget()]
  }
}

function targetInput(target: TargetValues): PromotionTargetInputDto {
  const input: PromotionTargetInputDto = {
    value: normalizeDecimal(target.value)
  }
  if (target.scope === 'MODEL') {
    input.productModelId = target.productModelId
    // Limite só em alvo por modelo; vazio = sem limite.
    const limit = target.unitLimit.trim()
    if (limit) input.unitLimit = Number(limit)
  } else if (target.scope === 'CATEGORY') {
    input.categoryId = target.categoryId
  }
  return input
}

export function toCreateDto(values: PromotionFormValues): CreatePromotionDto {
  return {
    name: values.name.trim(),
    kind: values.kind,
    startsAt: toIso(values.startsAt),
    endsAt: toIso(values.endsAt),
    ...(values.campaignId ? { campaignId: values.campaignId } : {}),
    targets: values.targets.map(targetInput)
  }
}

/**
 * Só manda o que o servidor aceita: encerrada à mão, o nome; iniciada, nome,
 * fim e os mesmos alvos (por id e valor) com limite igual ou maior; antes do
 * início, tudo.
 */
export function toUpdateDto(
  values: PromotionFormValues,
  promotion: PromotionDto,
  now: Date = new Date()
): UpdatePromotionDto {
  const locks = editLocks(promotion, now)
  const name = values.name.trim()
  if (locks.all) return { name }
  const endsAt = toIso(values.endsAt)
  if (locks.structure) {
    const targets: UpdatePromotionTargetDto[] = values.targets.map((target) => {
      const original = promotion.targets.find((t) => t.id === target.id)
      const limit = target.unitLimit.trim()
      return {
        id: target.id,
        ...(original?.productModelId
          ? { productModelId: original.productModelId }
          : {}),
        ...(original?.categoryId ? { categoryId: original.categoryId } : {}),
        value: original?.value ?? normalizeDecimal(target.value),
        unitLimit: limit ? Number(limit) : null
      }
    })
    return {
      name,
      endsAt,
      ...campaignPatch(values.campaignId, promotion.campaignId),
      targets
    }
  }
  return {
    name,
    kind: values.kind,
    startsAt: toIso(values.startsAt),
    endsAt,
    ...campaignPatch(values.campaignId, promotion.campaignId),
    targets: values.targets.map((target) => ({
      ...targetInput(target),
      ...(target.id ? { id: target.id } : {})
    }))
  }
}

/** Estado da tabela (servidor) em parâmetros da API: busca, estado e página. */
export function toPromotionsPageParams(query: {
  pageIndex: number
  pageSize: number
  columnFilters: { id: string; value: unknown }[]
  globalFilter?: string
}): GetPromotionsPageParams {
  const params: GetPromotionsPageParams = {
    page: query.pageIndex + 1,
    limit: query.pageSize
  }
  const search = query.globalFilter?.trim()
  if (search) params.q = search.slice(0, 80)
  const value = query.columnFilters.find(
    (entry) => entry.id === 'status'
  )?.value
  const status = Array.isArray(value)
    ? value.map(String).find(Boolean)
    : undefined
  if (status && (PROMOTION_STATUSES as readonly string[]).includes(status)) {
    params.status = status as PromotionStatus
  }
  return params
}
