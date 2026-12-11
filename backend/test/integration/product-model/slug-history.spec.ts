import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { SetProductModelSlugUseCase } from '@/modules/product-model/application/use-cases/set-product-model-slug.use-case'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest --maxWorkers=1 slug-history
 */
const d = pgEnabled ? describe : describe.skip

d('histórico de slug do modelo (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: ProductModelTypeOrmRepository
  let setSlug: SetProductModelSlugUseCase
  const cat = randomUUID() as UUID

  const model = async (slug: string, published: boolean) => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, status, published_at)
       VALUES ($1, $2, $3, 100, 'https://cdn.test/a.jpg', $4, 'ACTIVE', $5)`,
      [id, `M ${slug}`, cat, slug, published ? new Date() : null]
    )
    await ds.query(
      `INSERT INTO product_model_images (product_model_id, url, position) VALUES ($1, 'https://cdn.test/a.jpg', 0)`,
      [id]
    )
    return id
  }
  const history = (id: UUID) =>
    ds
      .query(
        `SELECT slug FROM product_model_slug_history WHERE product_model_id=$1 ORDER BY slug`,
        [id]
      )
      .then((rows: { slug: string }[]) => rows.map((r) => r.slug))

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [cat]
    )
    repo = new ProductModelTypeOrmRepository(
      ds.getRepository(ProductModelTypeOrmEntity)
    )
    setSlug = new SetProductModelSlugUseCase(repo)
  })
  afterAll(async () => drop?.())

  it('trocar o slug de um modelo publicado guarda o antigo como alias', async () => {
    const id = await model('anel-a', true)
    await setSlug.execute(id, 'anel-b')
    await setSlug.execute(id, 'anel-c')
    expect(await history(id)).toEqual(['anel-a', 'anel-b'])
  })

  it('modelo não publicado não guarda alias', async () => {
    const id = await model('rascunho-a', false)
    await setSlug.execute(id, 'rascunho-b')
    expect(await history(id)).toEqual([])
  })

  it('o alias fica reservado contra outros modelos, mas o dono pode voltar a ele', async () => {
    const id = await model('par-a', true)
    await setSlug.execute(id, 'par-b')
    expect(await repo.existsBySlug('par-a')).toBe(true)
    expect(await repo.existsBySlug('par-a', id)).toBe(false)
    const other = await model('outro', true)
    await expect(setSlug.execute(other, 'par-a')).rejects.toThrow(/em uso/)
    await setSlug.execute(id, 'par-a')
    expect(await history(id)).toEqual(['par-b'])
  })

  it('apagar o modelo apaga o histórico', async () => {
    const id = await model('del-a', true)
    await setSlug.execute(id, 'del-b')
    await repo.delete(id)
    expect(await history(id)).toEqual([])
  })
})
