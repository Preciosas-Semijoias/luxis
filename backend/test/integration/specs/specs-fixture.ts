import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ModelSupplierSpecTypeOrmRepository } from '@/shared/infra/persistence/typeorm/specs/model-supplier-spec.typeorm.repository'
import { BatchItemSpecTypeOrmRepository } from '@/shared/infra/persistence/typeorm/specs/batch-item-spec.typeorm.repository'
import { ListModelSupplierSpecsUseCase } from '@/modules/specs/application/use-cases/list-model-supplier-specs.use-case'
import { UpsertModelSupplierSpecUseCase } from '@/modules/specs/application/use-cases/upsert-model-supplier-spec.use-case'
import { DeleteModelSupplierSpecUseCase } from '@/modules/specs/application/use-cases/delete-model-supplier-spec.use-case'
import { GetBatchItemSpecsUseCase } from '@/modules/specs/application/use-cases/get-batch-item-specs.use-case'
import { UpsertBatchItemSpecUseCase } from '@/modules/specs/application/use-cases/upsert-batch-item-spec.use-case'
import { SetProductMeasuredWeightUseCase } from '@/modules/specs/application/use-cases/set-product-measured-weight.use-case'

export const specsEntities = [ProductTypeOrmEntity]

export function buildSpecsUseCases(ds: DataSource) {
  const msRepo = new ModelSupplierSpecTypeOrmRepository(ds)
  const biRepo = new BatchItemSpecTypeOrmRepository(ds)
  return {
    listSpecs: new ListModelSupplierSpecsUseCase(msRepo),
    upsertSpec: new UpsertModelSupplierSpecUseCase(msRepo),
    deleteSpec: new DeleteModelSupplierSpecUseCase(msRepo),
    getItems: new GetBatchItemSpecsUseCase(biRepo),
    upsertItem: new UpsertBatchItemSpecUseCase(biRepo),
    setWeight: new SetProductMeasuredWeightUseCase(biRepo)
  }
}

export async function addSupplier(ds: DataSource, name = 'Fornecedor A') {
  const id = randomUUID() as UUID
  await ds.query(
    `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
    [id, name]
  )
  return id
}

export async function addBatch(ds: DataSource, supplierId: string) {
  const id = randomUUID() as UUID
  await ds.query(`INSERT INTO batches (id, supplier_id) VALUES ($1, $2)`, [
    id,
    supplierId
  ])
  return id
}

export async function addModel(ds: DataSource, name = 'Brinco Gota') {
  const id = randomUUID() as UUID
  await ds.query(
    `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug)
     VALUES ($1, $2, $3, $4, 30, 'x', $3)`,
    [id, name, `${name}-${id.slice(0, 6)}`.toLowerCase(), randomUUID()]
  )
  return id
}

let serialCounter = 0

export async function addProduct(
  ds: DataSource,
  batchId: string,
  modelId: string,
  status = 'IN_STOCK',
  measuredWeightG: number | null = null
) {
  const id = randomUUID() as UUID
  await ds.query(
    `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, measured_weight_g)
     VALUES ($1, $2, $3, $4, 10, 30, $5, $6)`,
    [
      id,
      `0126A-AA-AAA-${String(++serialCounter).padStart(3, '0')}`,
      modelId,
      batchId,
      status,
      measuredWeightG
    ]
  )
  return id
}
