import { randomUUID, UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { DeleteCategoryUseCase } from '@/modules/category/application/use-cases/delete-category.use-case'
import { DeleteProductModelUseCase } from '@/modules/product-model/application/use-cases/delete-product-model.use-case'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CategoryTypeOrmRepository } from '@/shared/infra/persistence/typeorm/category/category.typeorm.repository'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Apagar categoria ou modelo usado por alvo de promoção: 409 claro, não 500.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 promotion-target-delete
 */
const d = pgEnabled ? describe : describe.skip

d('exclusão de categoria/modelo com alvo de promoção (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const adminId = randomUUID() as UUID
  const categoryId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const otherCategory = randomUUID() as UUID
  const otherModel = randomUUID() as UUID

  const promo = async (
    kind: string,
    scope: Record<string, UUID>,
    v: string
  ) => {
    const promoId = randomUUID()
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES ($1, 'Promo', $2, '2020-01-01', '2099-01-01', $3)`,
      [promoId, kind, adminId]
    )
    await ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, product_model_id, category_id, value)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        randomUUID(),
        promoId,
        scope.modelId ?? null,
        scope.categoryId ?? null,
        v
      ]
    )
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE')`,
      [adminId, `${adminId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Promocao', 'ACTIVE'), ($2, 'Livre', 'ACTIVE')`,
      [categoryId, otherCategory]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Modelo A', $2, 100, 'https://x.test/a.jpg', 'modelo-a'), ($3, 'Modelo B', $2, 100, 'https://x.test/b.jpg', 'modelo-b')`,
      [modelId, otherCategory, otherModel]
    )
    await promo('PERCENT_OFF', { categoryId }, '10')
    await promo('FIXED_PRICE', { modelId }, '50')
  })
  afterAll(async () => drop?.())

  it('categoria referenciada por alvo: 409 com mensagem de promoção, categoria intacta', async () => {
    const uc = new DeleteCategoryUseCase(
      new CategoryTypeOrmRepository(ds.getRepository(CategoryTypeOrmEntity))
    )
    const run = uc.execute(categoryId)
    await expect(run).rejects.toBeInstanceOf(ConflictException)
    await expect(uc.execute(categoryId)).rejects.toThrow(/promoção/)
    const [row] = await ds.query(`SELECT id FROM categories WHERE id = $1`, [
      categoryId
    ])
    expect(row).toBeDefined()
  })

  it('categoria sem alvo continua sendo apagada', async () => {
    const free = randomUUID() as UUID
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Vazia', 'ACTIVE')`,
      [free]
    )
    const uc = new DeleteCategoryUseCase(
      new CategoryTypeOrmRepository(ds.getRepository(CategoryTypeOrmEntity))
    )
    await expect(uc.execute(free)).resolves.toBeUndefined()
  })

  it('modelo referenciado por alvo: 409 com mensagem de promoção, modelo intacto', async () => {
    const uc = new DeleteProductModelUseCase(
      new ProductModelTypeOrmRepository(
        ds.getRepository(ProductModelTypeOrmEntity)
      ),
      { deleteByPublicUrl: jest.fn() } as never
    )
    await expect(uc.execute(modelId)).rejects.toBeInstanceOf(ConflictException)
    await expect(uc.execute(modelId)).rejects.toThrow(/promoção/)
    const [row] = await ds.query(
      `SELECT id FROM product_models WHERE id = $1`,
      [modelId]
    )
    expect(row).toBeDefined()
  })
})
