import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { PublicRegionStockDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import type { SiteSettingsRepository } from '@/modules/site-settings/domain/repositories/site-settings.repository'
import type { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'

@Injectable()
export class GetRegionStockUseCase {
  constructor(
    @Inject('CustomerRepository')
    private readonly customers: CustomerRepository,
    @Inject('SiteSettingsRepository')
    private readonly siteSettings: SiteSettingsRepository,
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly catalog: Pick<
      CatalogQueryRepository,
      'findBySlug' | 'regionStock'
    >
  ) {}

  /**
   * Peças do modelo em revendedoras dentro do raio das Configurações, a partir
   * das coordenadas da cliente. Sem cadastro ou sem coordenadas: 0. Só a soma
   * sai daqui, nunca nomes. Peça fora do catálogo: 404 (igual ao detalhe).
   */
  async execute(
    principal: CustomerPrincipal,
    slug: string
  ): Promise<PublicRegionStockDto> {
    const item = await this.catalog.findBySlug(slug)
    if (!item) throw new NotFoundException('Product not found')
    const customer = await this.customers.findByCognitoSub(principal.sub)
    if (
      !customer ||
      typeof customer.lat !== 'number' ||
      typeof customer.lng !== 'number'
    ) {
      return { units: 0 }
    }
    const settings = await this.siteSettings.get()
    const units = await this.catalog.regionStock(
      item.modelId,
      { lat: customer.lat, lng: customer.lng },
      settings.radiusKm
    )
    return { units }
  }
}
