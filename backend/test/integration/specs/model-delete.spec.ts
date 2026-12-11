import { ConflictException } from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { DeleteProductModelUseCase } from '@/modules/product-model/application/use-cases/delete-product-model.use-case'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import {
  addBatch,
  addModel,
  addProduct,
  addSupplier,
  buildSpecsUseCases
} from './specs-fixture'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs/model-delete --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Apagar modelo com combinado ou conferência (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let uc: ReturnType<typeof buildSpecsUseCases>
  let deleteImage: jest.Mock
  let useCase: DeleteProductModelUseCase

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity
    ]))
    uc = buildSpecsUseCases(ds)
    deleteImage = jest.fn().mockResolvedValue(undefined)
    useCase = new DeleteProductModelUseCase(
      new ProductModelTypeOrmRepository(
        ds.getRepository(ProductModelTypeOrmEntity)
      ),
      { deleteByPublicUrl: deleteImage } as never
    )
  })
  afterAll(async () => drop?.())
  beforeEach(() => deleteImage.mockClear())

  const newModel = async (photo?: string) => {
    const id = await addModel(ds)
    await ds.query(
      `UPDATE product_models SET photo_url=$2, slug=$3 WHERE id=$1`,
      [
        id,
        photo ?? `https://cdn.example.test/product-models/${id}.jpg`,
        `modelo-${id.slice(0, 8)}`
      ]
    )
    return id
  }
  const exists = async (id: UUID) =>
    (await ds.query(`SELECT 1 FROM product_models WHERE id=$1`, [id])).length >
    0

  it('com combinado: 409 em pt, imagem não apagada, modelo intacto', async () => {
    const supplier = await addSupplier(ds)
    const model = await newModel()
    await uc.upsertSpec.execute(model, supplier, { agreedWeightG: 2 })
    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ConflictException
    )
    await expect(useCase.execute(model)).rejects.toThrow(
      /Este modelo tem combinado ou conferência registrados/
    )
    expect(deleteImage).not.toHaveBeenCalled()
    expect(await exists(model)).toBe(true)
  })

  it('com conferência (sem combinado cadastrado): 409, imagem e modelo intactos', async () => {
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await newModel()
    await addProduct(ds, batch, model)
    await uc.upsertItem.execute(batch as never, model, {
      measuredAvgWeightG: 2
    })
    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ConflictException
    )
    expect(deleteImage).not.toHaveBeenCalled()
    expect(await exists(model)).toBe(true)
  })

  it('modelo sem especificação continua apagável (imagem apagada antes do modelo)', async () => {
    const model = await newModel()
    await useCase.execute(model)
    expect(deleteImage).toHaveBeenCalledTimes(1)
    expect(await exists(model)).toBe(false)
  })

  it('imagem compartilhada com outro modelo só é apagada quando o último some', async () => {
    const shared = 'https://cdn.example.test/product-models/compartilhada.jpg'
    const first = await newModel(shared)
    const second = await newModel(shared)
    await useCase.execute(first)
    expect(deleteImage).not.toHaveBeenCalled()
    await useCase.execute(second)
    expect(deleteImage).toHaveBeenCalledTimes(1)
    expect(deleteImage).toHaveBeenCalledWith(shared)
  })

  it('modelo inexistente continua 404', async () => {
    await expect(useCase.execute(randomUUID() as UUID)).rejects.toThrow(
      /not found/i
    )
  })
})
