import { Injectable, Inject, NotFoundException } from '@nestjs/common'
import { UUID } from 'crypto'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { ProductRepository } from '@/modules/product/domain/repositories/product.repository'
import { ISalePriceCalculator } from '@/modules/sale/domain/services/sale-price-calculator.interface'

@Injectable()
export class SalePriceCalculatorService implements ISalePriceCalculator {
  constructor(
    @Inject('ProductRepository')
    private readonly productRepository: ProductRepository
  ) {}

  /** Preço efetivo da peça: o aplicado (venda de pedido) ou o `salePrice`. */
  async calculateTotal(
    productIds: UUID[],
    appliedPrices?: Map<UUID, string>
  ): Promise<Currency> {
    const products = await this.productRepository.findManyByIds(productIds)

    if (products.length !== productIds.length) {
      throw new NotFoundException('Uma ou mais peças não foram encontradas.')
    }

    const total = products
      .map((p) =>
        parseFloat(appliedPrices?.get(p.id) ?? p.salePrice.getValue())
      )
      .reduce((sum, price) => sum + price, 0)

    return new Currency(total.toFixed(2))
  }
}
