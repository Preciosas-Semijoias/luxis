import { Inject, Injectable } from '@nestjs/common'
import { ModelPricesDto } from '@/modules/product-model/application/dtos/model-prices.dto'
import { ProductModelPriceQuery } from '@/modules/product-model/domain/repositories/product-model-price.query'

@Injectable()
export class GetModelPricesUseCase {
  constructor(
    @Inject('ProductModelPriceQuery')
    private readonly query: ProductModelPriceQuery
  ) {}

  execute(): Promise<ModelPricesDto[]> {
    return this.query.findAll()
  }
}
