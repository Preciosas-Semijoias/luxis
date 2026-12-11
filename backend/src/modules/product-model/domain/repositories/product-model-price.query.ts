import { ModelPricesDto } from '@/modules/product-model/application/dtos/model-prices.dto'

/** Leitura de faixa e detalhe de preços por modelo, derivados das peças. */
export abstract class ProductModelPriceQuery {
  abstract findAll(): Promise<ModelPricesDto[]>
}
