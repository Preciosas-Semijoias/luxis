import { ProductMeasuredWeightReader } from '@/modules/product/application/services/product-measured-weight.reader'
import { GetBatchDto } from '@/modules/batch/application/dtos/get-batch.dto'
import { GetBatchProductDto } from '@/modules/batch/application/dtos/get-batch-product.dto'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Batch } from '@/modules/batch/domain/entities/batch.entity'
import { BatchRepository } from '@/modules/batch/domain/repositories/batch.repository'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { Product } from '@/modules/product/domain/entities/product.entity'
import { ProductRepository } from '@/modules/product/domain/repositories/product.repository'
import { SupplierRepository } from '@/modules/supplier/domain/repositories/supplier.repository'
import { Injectable, Inject } from '@nestjs/common'
import { UUID } from 'crypto'

@Injectable()
export class GetAllBatchUseCase {
  constructor(
    @Inject('BatchRepository')
    private readonly batchRepository: BatchRepository,
    @Inject('ProductRepository')
    private readonly productRepository: ProductRepository,
    @Inject('SupplierRepository')
    private readonly supplierRepository: SupplierRepository,
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository,
    private readonly measuredWeights: ProductMeasuredWeightReader
  ) {}

  async execute(): Promise<GetBatchDto[]> {
    return this.enrich(await this.batchRepository.findAll())
  }

  /** Monta os DTOs (fornecedor, peças e modelos) de uma lista de lotes com poucas consultas. */
  async enrich(batches: Batch[]): Promise<GetBatchDto[]> {
    if (batches.length === 0) return []

    const supplierIds = [...new Set(batches.map((b) => b.supplierId))]
    const batchIds = batches.map((b) => b.id)

    // Uma consulta para todos os lotes (em vez de uma por lote).
    const [suppliers, allProducts] = await Promise.all([
      this.supplierRepository.findManyByIds(supplierIds),
      this.productRepository.findByBatchIds(batchIds)
    ])
    const supplierMap = new Map(suppliers.map((s) => [s.id, s]))

    const modelIds = [...new Set(allProducts.map((p) => p.modelId))]
    const models =
      modelIds.length > 0
        ? await this.productModelRepository.findManyByIds(modelIds)
        : []
    const modelMap = new Map(models.map((m) => [m.id, m]))

    // Peças nascidas de troca não entram nos totais de compra do lote.
    const weights = await this.measuredWeights.byIds(
      allProducts.map((p) => p.id)
    )
    const exchangeBorn = await this.productRepository.findExchangeBornIds(
      allProducts.map((p) => p.id)
    )

    const productsByBatch = new Map<UUID, Product[]>()
    for (const product of allProducts) {
      const list = productsByBatch.get(product.batchId) ?? []
      list.push(product)
      productsByBatch.set(product.batchId, list)
    }

    return batches.map((batch) => {
      const products = productsByBatch.get(batch.id) ?? []

      const items = products.map((p) => {
        const item = new GetBatchProductDto(
          p.id,
          p.serialNumber,
          p.modelId,
          p.batchId,
          p.unitCost,
          p.salePrice,
          p.status
        )
        item.modelName =
          modelMap.get(p.modelId)?.name ?? new ModelName('Sem modelo')
        item.quantity = 1
        item.exchangeBorn = exchangeBorn.has(p.id)
        item.measuredWeightG = weights.get(p.id) ?? null
        return item
      })

      const purchased = products.filter((p) => !exchangeBorn.has(p.id))
      const totalCostValue = purchased.reduce(
        (acc, p) => acc + Number(p.unitCost.getValue()),
        0
      )

      return {
        id: batch.id,
        arrivalDate: batch.arrivalDate,
        supplierId: batch.supplierId,
        supplierName:
          supplierMap.get(batch.supplierId)?.name?.getValue?.() || '',
        totalItems: purchased.length,
        totalCost: new Currency(totalCostValue.toFixed(2)),
        items
      }
    })
  }
}
