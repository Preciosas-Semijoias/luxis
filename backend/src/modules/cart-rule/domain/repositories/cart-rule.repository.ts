import type { UUID } from 'crypto'
import type { EntityManager } from 'typeorm'
import type { EngineRule } from '@/modules/cart-rule/domain/cart-rule.types'

export type ActiveCartRule = EngineRule & {
  name: string
  /** Unidades de uso em pedidos CONTACTED, ou NEW com menos de 48 h (só para exibir). */
  reserved: number
  usesConsumed: number
  maxUses: number | null
  /** Resgates da cliente informada nesta regra. */
  customerRedemptions: number
  perCustomerUses: number | null
  exhausted: boolean
  /** Regra exclusiva: ids das clientes listadas; `null` = vale para todas. */
  eligibleCustomerIds: UUID[] | null
}

export interface CartRuleRepository {
  /**
   * Regras automáticas (sem código) vigentes em `now` (`starts_at <= now <
   * ends_at`, não encerradas) mais a regra do cupom informado (normalizado:
   * trim, maiúsculas), mesmo fora da vigência, para o motor dar a dica certa.
   * Cupom desconhecido: nenhuma linha. Uma consulta só.
   */
  findActive(
    now: Date,
    couponCode: string | null,
    customerId: UUID | null
  ): Promise<ActiveCartRule[]>
  /**
   * Regras pelos ids, SEM filtro de vigência nem de encerramento (o pedido
   * existente mantém as regras que o pegaram), com os resgates da cliente.
   */
  findByIds(ids: UUID[], customerId: UUID | null): Promise<ActiveCartRule[]>
  /** `consume` na própria transação (a trava da regra vale até o commit). */
  consumeAtomic(
    ruleId: UUID,
    customerId: UUID,
    orderId: UUID,
    discount: string
  ): Promise<boolean>
  /** `release` na própria transação (apaga o resgate e devolve o uso juntos). */
  releaseAtomic(ruleId: UUID, orderId: UUID): Promise<void>
  /**
   * A cliente já comprou: venda com status fora de PENDING/CANCELLED ou pedido
   * CONFIRMED (a venda criada pela administração nasce PENDING).
   */
  hasConfirmedSale(customerId: UUID): Promise<boolean>
  /**
   * Consome um uso e grava o resgate da cliente (também de regra sem nenhum
   * limite: o contador e o relatório de usos valem para todas). `false` se o
   * limite total ou o limite por cliente (1 para primeira compra) já foi
   * atingido. Idempotente por (regra, pedido).
   * Rode dentro de uma transação: a trava da linha da regra serializa os
   * consumos concorrentes até o commit.
   */
  consume(
    manager: EntityManager | undefined,
    ruleId: UUID,
    customerId: UUID,
    orderId: UUID,
    discount: string
  ): Promise<boolean>
  /** Apaga o resgate do pedido e devolve a unidade (sem efeito se não houver). */
  release(
    manager: EntityManager | undefined,
    ruleId: UUID,
    orderId: UUID
  ): Promise<void>
}

export const CART_RULE_REPOSITORY = 'CartRuleRepository'
