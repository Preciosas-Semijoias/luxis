import { ForbiddenException, Inject, Injectable } from '@nestjs/common'
import {
  ProductPage,
  ProductRepository
} from '@/modules/product/domain/repositories/product.repository'
import { ProductPageQueryDto } from '@/modules/product/application/dtos/product-page-query.dto'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { IInventoryService } from '@/modules/inventory/domain/services/inventory.interface'

@Injectable()
export class GetProductsPageUseCase {
  constructor(
    @Inject('ProductRepository')
    private readonly productRepo: ProductRepository,
    @Inject('InventoryService')
    private readonly inventoryService: IInventoryService
  ) {}

  async execute(
    query: ProductPageQueryDto,
    user: UserPayload
  ): Promise<ProductPage> {
    if (user.role === Role.ADMIN || user.role === Role.ASSISTANT) {
      return this.productRepo.findPage(query)
    }

    if (user.role === Role.RESELLER) {
      // A revendedora só enxerga (e pagina) as peças do próprio estoque.
      const inventory = await this.inventoryService.getInventory(user.id, user)
      // Ordenar por custo revelaria a ordem dos valores que ela não pode ver.
      // O repositório lê o campo sem diferenciar maiúsculas: comparar igual.
      const sort = /^\s*unitcost/i.test(query.sort ?? '')
        ? undefined
        : query.sort
      return this.productRepo.findPage(
        { ...query, sort },
        inventory?.products ?? []
      )
    }

    throw new ForbiddenException(
      'Você não tem permissão para consultar as peças.'
    )
  }
}
