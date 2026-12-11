import { ConflictException } from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { DeleteProductModelUseCase } from '@/modules/product-model/application/use-cases/delete-product-model.use-case'
import { DeleteProductUseCase } from '@/modules/product/application/use-cases/delete-product.use-case'
import { DeleteSupplierUseCase } from '@/modules/supplier/application/use-cases/delete-supplier.use-case'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { SupplierTypeOrmRepository } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.repository'
import {
  addBatch,
  addModel,
  addProduct,
  addSupplier,
  buildSpecsUseCases
} from '../specs/specs-fixture'

/**
 * Janela de corrida entre a checagem de histórico e o DELETE: o histórico
 * "aparece" depois da checagem (simulado escondendo a checagem), a FK recusa e
 * o caso de uso responde 409 em pt, não 500.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/delete-race --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('apagar com histórico que chega durante o DELETE (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const user = randomUUID() as UUID

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity
    ]))
  })
  afterAll(async () => drop?.())

  /** DataSource cujas consultas que casam `hide` voltam vazias (a checagem "perdeu" a corrida). */
  const blindTo = (hide: RegExp) =>
    ({
      transaction: (fn: (m: unknown) => Promise<unknown>) =>
        ds.transaction((manager) =>
          fn({
            query: (sql: string, params?: unknown[]) =>
              hide.test(sql) ? [] : manager.query(sql, params)
          })
        )
    }) as unknown as DataSource
  const count = async (sql: string, params: unknown[]) =>
    Number((await ds.query(sql, params))[0].n)

  it('fornecedor: combinado novo depois da checagem vira 409 em pt e o fornecedor continua', async () => {
    const supplier = await addSupplier(ds)
    const model = await addModel(ds)
    await buildSpecsUseCases(ds).upsertSpec.execute(model, supplier, {
      agreedWeightG: 2
    })
    const useCase = new DeleteSupplierUseCase(
      new SupplierTypeOrmRepository(ds.getRepository(SupplierTypeOrmEntity)),
      blindTo(/FROM model_supplier_specs/)
    )
    const error = await useCase.execute(supplier).catch((e) => e)
    expect(error).toBeInstanceOf(ConflictException)
    expect(error.message).toMatch(/ganhou histórico/)
    expect(
      await count(`SELECT count(*) n FROM suppliers WHERE id=$1`, [supplier])
    ).toBe(1)
  })

  it('peça: ocorrência nova depois da checagem vira 409 em pt e a peça continua', async () => {
    const batch = await addBatch(ds, await addSupplier(ds))
    const piece = await addProduct(ds, batch, await addModel(ds))
    await ds.query(
      `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by)
       VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'CANCELLED', $3)`,
      [randomUUID(), piece, user]
    )
    const useCase = new DeleteProductUseCase(
      new ProductTypeOrmRepository(ds.getRepository(ProductTypeOrmEntity)),
      blindTo(/FROM quality_occurrences/)
    )
    const error = await useCase.execute(piece).catch((e) => e)
    expect(error).toBeInstanceOf(ConflictException)
    expect(error.message).toMatch(/ganhou histórico/)
    expect(
      await count(`SELECT count(*) n FROM products WHERE id=$1`, [piece])
    ).toBe(1)
  })

  describe('modelo', () => {
    const build = (deleteImage: jest.Mock) => {
      const real = new ProductModelTypeOrmRepository(
        ds.getRepository(ProductModelTypeOrmEntity)
      )
      // `hasSpecs` "perdeu" a corrida: diz que não há, mas o combinado já existe.
      const racing = Object.assign(Object.create(real), {
        hasSpecs: async () => false
      })
      return new DeleteProductModelUseCase(racing, {
        deleteByPublicUrl: deleteImage
      } as never)
    }
    const modelWithPhoto = async () => {
      const id = await addModel(ds)
      await ds.query(
        `UPDATE product_models SET photo_url=$2, slug=$3 WHERE id=$1`,
        [
          id,
          `https://cdn.example.test/product-models/${id}.jpg`,
          `modelo-${id.slice(0, 8)}`
        ]
      )
      return id
    }

    it('combinado novo depois da checagem: 409 em pt, modelo e imagem intactos', async () => {
      const model = await modelWithPhoto()
      await buildSpecsUseCases(ds).upsertSpec.execute(
        model,
        await addSupplier(ds),
        { agreedWeightG: 2 }
      )
      const deleteImage = jest.fn().mockResolvedValue(undefined)
      const error = await build(deleteImage)
        .execute(model)
        .catch((e) => e)
      expect(error).toBeInstanceOf(ConflictException)
      expect(error.message).toMatch(/ganhou histórico/)
      expect(deleteImage).not.toHaveBeenCalled()
      expect(
        await count(`SELECT count(*) n FROM product_models WHERE id=$1`, [
          model
        ])
      ).toBe(1)
    })

    it('modelo livre: apaga o modelo e só então a imagem; falha da imagem não vira erro', async () => {
      const order: string[] = []
      const model = await modelWithPhoto()
      const deleteImage = jest.fn(async () => {
        order.push(
          (await count(`SELECT count(*) n FROM product_models WHERE id=$1`, [
            model
          ])) === 0
            ? 'imagem-depois-do-delete'
            : 'imagem-antes-do-delete'
        )
        throw new Error('S3 fora')
      })
      await build(deleteImage).execute(model)
      expect(order).toEqual(['imagem-depois-do-delete'])
    })
  })
})
