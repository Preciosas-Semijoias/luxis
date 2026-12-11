import { Inject, Injectable, NotFoundException } from '@nestjs/common'

import { Product } from '@/modules/product/domain/entities/product.entity'
import { ProductRepository } from '@/modules/product/domain/repositories/product.repository'
import { UpdateProductDto } from '@/modules/product/application/dtos/update-product.dto'
import { UUID } from 'crypto'
import { assertProductEditable } from '@/modules/product/domain/services/product-edit-rules'
import { Currency } from '@/shared/common/value-object/currency.vo'

@Injectable()
export class UpdateProductUseCase {
  constructor(
    @Inject('ProductRepository') private readonly productRepo: ProductRepository
  ) {}

  async execute(id: UUID, input: UpdateProductDto): Promise<Product> {
    let product = await this.productRepo.findById(id)
    if (!product) {
      throw new NotFoundException('Peça não encontrada.')
    }
    assertProductEditable(
      {
        status: product.status,
        serial: product.serialNumber.getValue(),
        unitCost: product.unitCost.getValue()
      },
      input.unitCost
    )
    product! = new Product(
      product.id,
      product.serialNumber,
      product.modelId,
      product.batchId,
      input.unitCost ? new Currency(input.unitCost) : product.unitCost,
      input.salePrice ? new Currency(input.salePrice) : product.salePrice,
      product.status
    )

    return await this.productRepo.update(product)
  }
}
