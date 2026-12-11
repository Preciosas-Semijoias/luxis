import { UUID } from 'crypto'
import { Repository } from 'typeorm'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SaleProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale-product.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { onlyBillableSales } from '@/shared/common/utils/sale-kpi.helper'
import { TotalBillingReturnDto } from '@/modules/kpi/admin/application/dtos/sale/total-billing-return.dto'

/**
 * Faturamento atribuível ao lote: soma do preço efetivo das peças (preço aplicado, senão o salePrice) do lote
 * que constam em vendas efetivas (via sale_products). Somar por peça evita
 * duplicar o total da venda quando ela tem várias peças do mesmo lote.
 */
export async function totalBillingByBatchId(
  saleRepo: Repository<SaleTypeOrmEntity>,
  batchId: UUID
): Promise<TotalBillingReturnDto> {
  const qb = saleRepo
    .createQueryBuilder('sale')
    .innerJoin(
      SaleProductTypeOrmEntity,
      'saleProduct',
      'saleProduct.saleId = sale.id'
    )
    .innerJoin(
      ProductTypeOrmEntity,
      'product',
      'product.id = saleProduct.productId'
    )
    .where('product.batchId = :batchId', { batchId })
    .select(
      'SUM(COALESCE(saleProduct.appliedPrice, product.salePrice))',
      'total'
    )
  onlyBillableSales(qb)
  const result = await qb.getRawOne<{ total: string }>()
  return {
    start: new Date(0),
    end: new Date(),
    total: parseFloat(result?.total || '0')
  }
}
