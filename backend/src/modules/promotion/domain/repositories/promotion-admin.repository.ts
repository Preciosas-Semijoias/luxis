import type { UUID } from 'crypto'
import type {
  PromotionKind,
  PromotionStatus
} from '@/modules/promotion/domain/promotion.types'

/** Alvo como a administração o vê: nomes, preço base atual e uso do limite. */
export interface PromotionTargetView {
  id: UUID
  productModelId: UUID | null
  productModelName: string | null
  categoryId: UUID | null
  categoryName: string | null
  /** Preço base atual do modelo; `null` em alvo de categoria ou catálogo todo. */
  basePrice: string | null
  value: string
  unitLimit: number | null
  unitsConsumed: number
  /** Unidades (menos retiradas) de pedidos CONTACTED e de NEW com menos de 48 horas. */
  reserved: number
}

export interface PromotionView {
  id: UUID
  name: string
  kind: PromotionKind
  startsAt: Date
  endsAt: Date
  endedAt: Date | null
  createdBy: UUID
  createdAt: Date
  campaignId: UUID | null
  campaignName: string | null
  targets: PromotionTargetView[]
}

export interface PromotionTargetWrite {
  /** Presente = atualiza o alvo existente (mantém o consumido); ausente = novo. */
  id?: UUID
  productModelId: UUID | null
  categoryId: UUID | null
  value: string
  unitLimit: number | null
}

export interface PromotionPageFilter {
  status?: PromotionStatus
  q?: string
  /** Só as ligadas a esta campanha. */
  campaignId?: UUID
  page: number
  limit: number
}

export interface PromotionAdminRepository {
  create(input: {
    name: string
    kind: PromotionKind
    startsAt: Date
    endsAt: Date
    createdBy: UUID
    /** Ligada a uma campanha: as datas precisam caber na janela dela (409 OFFER_OUTSIDE_CAMPAIGN_WINDOW). */
    campaignId?: UUID | null
    targets: PromotionTargetWrite[]
  }): Promise<UUID>
  /**
   * Com `targets`, a lista passa a ser exatamente esta: ids existentes são
   * atualizados (valor e limite, mantendo o consumido), os sem id entram e os
   * que ficaram de fora saem. As regras de edição são reconferidas sob o lock
   * da promoção, com `now`: lança 409 se ela já começou e o patch mexe no que
   * só vale antes (início, tipo, alvos, valores), ou baixa um limite; 400 se
   * está encerrada à mão; 409 ao apagar alvo com consumo ou pedido.
   */
  update(
    id: UUID,
    patch: {
      name?: string
      kind?: PromotionKind
      startsAt?: Date
      endsAt?: Date
      /** `null` desliga; id liga (datas efetivas precisam caber na campanha). */
      campaignId?: UUID | null
      targets?: PromotionTargetWrite[]
    },
    now?: Date
  ): Promise<void>
  /** Grava `ended_at`. */
  end(id: UUID, now: Date): Promise<void>
  findById(id: UUID): Promise<PromotionView | null>
  /** Mais recentes primeiro (início, depois criação). */
  findPage(
    filter: PromotionPageFilter,
    now: Date
  ): Promise<{ items: PromotionView[]; total: number }>
  findExistingCategoryIds(ids: UUID[]): Promise<UUID[]>
}

export const PROMOTION_ADMIN_REPOSITORY = 'PromotionAdminRepository'
