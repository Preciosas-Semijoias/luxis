import type { UUID } from 'crypto'

export const RESELLER_CATALOG_REPOSITORY = 'ResellerCatalogRepository'

/** Dona de um link válido. `phone` é o cadastrado (nunca sai em rota pública). */
export interface CatalogOwner {
  resellerId: UUID
  firstName: string
  phone: string
}

export abstract class ResellerCatalogRepository {
  /**
   * Dona do código: revendedora ativa com telefone que vira WhatsApp. Código
   * fora do padrão devolve null sem consultar o banco.
   */
  abstract findActiveOwner(code: string): Promise<CatalogOwner | null>
  abstract getCode(resellerId: UUID): Promise<string | null>
  abstract setCode(resellerId: UUID, code: string | null): Promise<void>
  /** Quais dos modelos têm ao menos uma unidade ASSIGNED no estoque dela. */
  abstract findHeldModelIds(
    resellerId: UUID,
    modelIds: UUID[]
  ): Promise<Set<UUID>>
}
