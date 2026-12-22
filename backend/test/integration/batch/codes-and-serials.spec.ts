import { randomUUID, UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { renumberSerials } from '@/shared/infra/database/maintenance/renumber-serials'
import { CreateBatchUseCase } from '@/modules/batch/application/use-cases/create-batch.use-case'
import { ProductEntryResolver } from '@/modules/batch/application/services/product-entry-resolver.service'
import { CreateCategoryUseCase } from '@/modules/category/application/use-cases/create-category.use-case'
import { UpdateCategoryUseCase } from '@/modules/category/application/use-cases/update-category.use-case'
import { UpdateProductModelUseCase } from '@/modules/product-model/application/use-cases/update-product-model.use-case'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CategoryTypeOrmRepository } from '@/shared/infra/persistence/typeorm/category/category.typeorm.repository'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelSlugHistoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-slug-history.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'

const d = pgEnabled ? describe : describe.skip

d('siglas, tags e números de série (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let categories: CategoryTypeOrmRepository
  let models: ProductModelTypeOrmRepository
  let createBatch: CreateBatchUseCase
  let createCategory: CreateCategoryUseCase
  const supplierId = randomUUID() as UUID
  const december = new Date(2026, 11, 10)

  const serialsOf = async (batchId: string): Promise<string[]> =>
    (
      await ds.query(
        `SELECT serial_number FROM products WHERE batch_id=$1 ORDER BY serial_number`,
        [batchId]
      )
    ).map((r: { serial_number: string }) => r.serial_number)
  const entry = (modelName: string, categoryId: UUID, extra = {}) => ({
    modelName,
    categoryId,
    quantity: 2,
    unitCost: '10.00',
    salePrice: '30.00',
    ...extra
  })
  const batchOf = (...entries: ReturnType<typeof entry>[]) =>
    createBatch.execute({
      arrivalDate: december,
      supplierId,
      entries
    } as never)

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      BatchTypeOrmEntity,
      CategoryTypeOrmEntity,
      ProductTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ProductModelMergeTypeOrmEntity,
      ProductModelSlugHistoryTypeOrmEntity
    ]))
    categories = new CategoryTypeOrmRepository(
      ds.getRepository(CategoryTypeOrmEntity)
    )
    models = new ProductModelTypeOrmRepository(
      ds.getRepository(ProductModelTypeOrmEntity)
    )
    createCategory = new CreateCategoryUseCase(categories)
    createBatch = new CreateBatchUseCase(
      ds,
      new ProductEntryResolver(models, categories, {
        log: () => undefined
      } as never)
    )
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'Fornecedor', '11999999999')`,
      [supplierId]
    )
  })
  afterAll(async () => drop?.())
  afterEach(async () => {
    await ds.query(`DELETE FROM products`)
    await ds.query(`DELETE FROM batches`)
    await ds.query(`DELETE FROM product_models`)
    await ds.query(`DELETE FROM categories`)
  })

  it('a numeração continua entre lotes: a tag nunca se repete', async () => {
    const cat = await createCategory.execute({ name: 'Braceletes' })
    const first = await batchOf(entry('Bracelete Torcido', cat.id))
    const second = await batchOf(entry('Bracelete Torcido', cat.id))
    expect(await serialsOf(first.id)).toEqual([
      '1226A-BRAC-TORCI-001',
      '1226A-BRAC-TORCI-002'
    ])
    expect(await serialsOf(second.id)).toEqual([
      '1226B-BRAC-TORCI-003',
      '1226B-BRAC-TORCI-004'
    ])
  })

  it('a letra segue a maior do mês mesmo depois de excluir um lote', async () => {
    const cat = await createCategory.execute({ name: 'Braceletes' })
    const first = await batchOf(entry('Bracelete Torcido', cat.id))
    await batchOf(entry('Bracelete Torcido', cat.id))
    await ds.query(`DELETE FROM products WHERE batch_id=$1`, [first.id])
    await ds.query(`DELETE FROM batches WHERE id=$1`, [first.id])
    const third = await batchOf(entry('Bracelete Torcido', cat.id))
    expect((await serialsOf(third.id))[0]).toBe('1226C-BRAC-TORCI-005')
  })

  it('lotes simultâneos não repetem série', async () => {
    const cat = await createCategory.execute({ name: 'Braceletes' })
    await batchOf(entry('Bracelete Torcido', cat.id))
    const batches = await Promise.all(
      Array.from({ length: 4 }, () =>
        batchOf(entry('Bracelete Torcido', cat.id))
      )
    )
    const serials = (
      await Promise.all(batches.map((b) => serialsOf(b.id)))
    ).flat()
    expect(new Set(serials.map((s) => s.slice(6))).size).toBe(8)
    expect(new Set(serials.map((s) => s.slice(0, 5))).size).toBe(4)
  })

  it('categoria com acento registra lote', async () => {
    const cat = await createCategory.execute({ name: 'Óculos' })
    const batch = await batchOf(entry('Óculos Redondo', cat.id))
    expect((await serialsOf(batch.id))[0]).toBe('1226A-OCUL-REDON-001')
  })

  it('modelo novo aceita a sigla escolhida no lote', async () => {
    const cat = await createCategory.execute({ name: 'Anéis' })
    const batch = await batchOf(
      entry('Anel Elos Prateado', cat.id, { modelCode: 'epr' })
    )
    expect((await serialsOf(batch.id))[0]).toBe('1226A-ANEI-EPR-001')
  })

  it('sigla repetida é recusada, dizendo de quem é e qual está livre', async () => {
    await createCategory.execute({ name: 'Brincos' })
    await expect(
      createCategory.execute({ name: 'Bracelete', code: 'brin' })
    ).rejects.toThrow(/BRIN já é de "Brincos"\. Escolha outra, como BRAC/)
    const cat = await createCategory.execute({ name: 'Anéis' })
    await batchOf(entry('Anel Lua', cat.id))
    await expect(
      batchOf(entry('Anel Sol', cat.id, { modelCode: 'LUA' }))
    ).rejects.toBeInstanceOf(ConflictException)
  })

  it('trocar a sigla vale para o próximo lote e não mexe nas peças', async () => {
    const cat = await createCategory.execute({ name: 'Anéis' })
    const old = await batchOf(entry('Anel Lua', cat.id))
    await new UpdateCategoryUseCase(categories).execute(cat.id, {
      code: 'ANEL'
    })
    const [model] = await models.findAll()
    const update = new UpdateProductModelUseCase(models, {} as never)
    await update.execute(model.id, { code: 'LUNAR' })
    // Salvar sem mexer na sigla mantém a que está.
    const kept = await update.execute(model.id, { name: 'Anel Luar' })
    expect(kept.code).toBe('LUNAR')
    const next = await batchOf(entry('Anel Luar', cat.id))
    expect((await serialsOf(old.id))[0]).toBe('1226A-ANEI-LUA-001')
    expect((await serialsOf(next.id))[0]).toBe('1226B-ANEL-LUNAR-001')
  })

  it('renumera as peças antigas no formato novo, em ordem de chegada', async () => {
    const cat = await createCategory.execute({ name: 'Anéis' })
    const batch = await batchOf(entry('Anel Lua', cat.id))
    await ds.query(
      `UPDATE products SET serial_number =
         replace(serial_number, '-ANEI-LUA-', '-AN-ALU-')`
    )
    expect(await renumberSerials(ds)).toBe(2)
    expect(await serialsOf(batch.id)).toEqual([
      '1226A-ANEI-LUA-001',
      '1226A-ANEI-LUA-002'
    ])
  })
})
