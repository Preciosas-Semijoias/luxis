import type { UUID } from 'crypto'
import type { Campaign } from '@/modules/campaign/domain/entities/campaign.entity'
import type {
  CampaignStatus,
  CampaignWrite,
  OfferRef,
  Window
} from '@/modules/campaign/domain/campaign.types'

export const CAMPAIGN_REPOSITORY = Symbol('CAMPAIGN_REPOSITORY')

export interface CampaignPageFilter {
  status?: CampaignStatus
  /** true = só arquivadas; false/undefined = só não arquivadas */
  archived?: boolean
  q?: string
  page: number
  limit: number
}

/** O que mudar nas ofertas ligadas, decidido sob o lock a partir das ofertas lidas. */
export interface OfferWrites {
  rewrite: { offer: OfferRef; window: Window }[]
  unlink: OfferRef[]
}

export interface CampaignRepository {
  /**
   * Grava dentro de transação com trava consultiva: se a janela cruzar a de
   * outra campanha não arquivada, lança 409 `CAMPAIGN_OVERLAP` com `{ id, name }`.
   */
  create(data: CampaignWrite, createdBy: UUID): Promise<Campaign>
  update(id: UUID, data: CampaignWrite): Promise<Campaign | null>
  /**
   * Como `update`, e na MESMA transação: lê as ofertas ligadas (promoções e
   * regras de carrinho) sob lock, chama `decide(ofertas, janelaAntiga)` e
   * aplica as reescritas de datas e os desligamentos. Qualquer falha desfaz tudo.
   */
  updateWithOffers(
    id: UUID,
    data: CampaignWrite,
    decide: (offers: OfferRef[], oldWindow: Window) => OfferWrites
  ): Promise<Campaign | null>
  findLinkedOffers(id: UUID): Promise<OfferRef[]>
  /** Campanha não arquivada (≠ `excludeId`) cuja janela cruza `[startsAt, endsAt)`. */
  findOverlap(
    startsAt: Date,
    endsAt: Date,
    excludeId: UUID | null
  ): Promise<{ id: UUID; name: string } | null>
  /** Alguma campanha (arquivada ou não) ainda usa esta URL em algum campo de imagem. */
  isImageUrlReferenced(url: string): Promise<boolean>
  /** A campanha não arquivada com `starts_at <= now < ends_at` (a janela única garante no máximo uma). */
  findActive(now: Date): Promise<Campaign | null>
  findById(id: UUID): Promise<Campaign | null>
  findPage(
    filter: CampaignPageFilter,
    now: Date
  ): Promise<{ items: Campaign[]; total: number }>
  archive(id: UUID, now: Date): Promise<Campaign | null>
}
