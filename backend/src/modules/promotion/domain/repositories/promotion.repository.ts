import type { UUID } from 'crypto'
import type { EntityManager } from 'typeorm'
import type { PromotionCandidate } from '@/modules/promotion/domain/promotion.types'

/** Situação do limite de um alvo, para decidir o preço na confirmação. */
export interface TargetUsage {
  targetId: UUID
  /** `null` = sem limite. */
  unitLimit: number | null
  unitsConsumed: number
}

/**
 * Pedidos abertos desta cliente criados desde `since` não contam em `reserved`:
 * o reenvio do mesmo carrinho os reaproveita (ou os expira) no checkout. Vale
 * só dentro do canal da cotação: o link de `catalogResellerId` ou, sem ele, o
 * catálogo geral. Pedido aberto no outro canal continua reservando.
 */
export interface ReservationExclusion {
  customerId: UUID
  since: Date
  catalogResellerId?: UUID | null
}

export interface PromotionRepository {
  /**
   * Limite e consumo dos alvos, inclusive de promoção vencida ou encerrada
   * (a confirmação honra o preço do pedido). Sem reservas: reserva de pedido
   * aberto não trava nada, o `consume` só confere consumido + unidades <= limite.
   */
  findTargetUsage(targetIds: UUID[]): Promise<TargetUsage[]>
  /**
   * Alvos de promoções vigentes em `now` (`starts_at <= now < ends_at`, não
   * encerradas) que valem para algum dos modelos/categorias, com `reserved`
   * (regra em `infra/reserved-units.sql.ts`: CONTACTED, e NEW nas primeiras
   * 48 horas; menos retiradas) já somado por alvo.
   */
  findCandidates(
    modelIds: UUID[],
    categoryIds: UUID[],
    now: Date,
    exclude?: ReservationExclusion
  ): Promise<PromotionCandidate[]>
  /** Consome `units` do limite do alvo; `false` se não couber. */
  consume(
    manager: EntityManager | undefined,
    targetId: UUID,
    units: number
  ): Promise<boolean>
  release(
    manager: EntityManager | undefined,
    targetId: UUID,
    units: number
  ): Promise<void>
}

export const PROMOTION_REPOSITORY = 'PromotionRepository'
