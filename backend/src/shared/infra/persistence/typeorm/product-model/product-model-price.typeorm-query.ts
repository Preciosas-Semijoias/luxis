import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  ModelPriceLineDto,
  ModelPricesDto
} from '@/modules/product-model/application/dtos/model-prices.dto'
import { ProductModelPriceQuery } from '@/modules/product-model/domain/repositories/product-model-price.query'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { CATALOG_AVAILABLE_STATUSES } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'

type Row = {
  model_id: string
  sale_price: string | null
  available: boolean | null
  quantity: number | null
  batch_codes: string[] | null
  suppliers: string[] | null
  last_arrival_at: Date | null
}

@Injectable()
export class ProductModelPriceTypeOrmQuery implements ProductModelPriceQuery {
  constructor(
    @InjectRepository(ProductModelTypeOrmEntity)
    private readonly repository: Repository<ProductModelTypeOrmEntity>
  ) {}

  async findAll(): Promise<ModelPricesDto[]> {
    // Um grupo por (modelo, preço, disponível ou não). O custo nunca é lido.
    const rows: Row[] = await this.repository.query(
      `SELECT pm.id AS model_id,
              p.sale_price::text AS sale_price,
              (p.status::text = ANY($1)) AS available,
              count(p.id)::int AS quantity,
              array_agg(DISTINCT left(p.batch_id::text, 8)) FILTER (WHERE p.id IS NOT NULL) AS batch_codes,
              array_agg(DISTINCT s.name) FILTER (WHERE s.name IS NOT NULL) AS suppliers,
              max(COALESCE(b.arrival_date, p.created_at)) AS last_arrival_at
         FROM product_models pm
         LEFT JOIN products p ON p.model_id = pm.id
         LEFT JOIN batches b ON b.id = p.batch_id
         LEFT JOIN suppliers s ON s.id = b.supplier_id
        GROUP BY pm.id, p.sale_price, (p.status::text = ANY($1))`,
      [CATALOG_AVAILABLE_STATUSES]
    )

    const byModel = new Map<string, Row[]>()
    for (const row of rows) {
      const list = byModel.get(row.model_id) ?? []
      list.push(row)
      byModel.set(row.model_id, list)
    }

    return [...byModel.entries()].map(([modelId, groups]) => {
      const withPieces = groups.filter((g) => g.sale_price !== null)
      const inStock = withPieces.filter((g) => g.available)
      // Sem estoque, a faixa e o detalhe usam todas as peças do modelo.
      const scope = inStock.length > 0 ? inStock : withPieces
      const prices: ModelPriceLineDto[] = scope
        .map((g) => ({
          salePrice: Number(g.sale_price),
          quantity: g.quantity ?? 0,
          batchCodes: g.batch_codes ?? [],
          suppliers: g.suppliers ?? [],
          lastArrivalAt: new Date(g.last_arrival_at as Date).toISOString()
        }))
        .sort((a, b) => a.salePrice - b.salePrice)
      return {
        modelId,
        inStockCount: inStock.reduce((n, g) => n + (g.quantity ?? 0), 0),
        minPrice: prices.length ? prices[0].salePrice : null,
        maxPrice: prices.length ? prices[prices.length - 1].salePrice : null,
        prices
      }
    })
  }
}
