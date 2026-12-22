import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { ProductEntryResolver } from '@/modules/batch/application/services/product-entry-resolver.service'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Description } from '@/shared/common/value-object/description.vo'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { ConflictException } from '@nestjs/common'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 find-or-create
 */
const d = pgEnabled ? describe : describe.skip

d('achar-ou-criar modelo por (nome, categoria) (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: ProductModelTypeOrmRepository
  let resolver: ProductEntryResolver

  const catA = randomUUID() as UUID
  const catB = randomUUID() as UUID

  const entry = (modelName: string, categoryId: UUID, extra = {}) =>
    ({
      modelName,
      categoryId,
      quantity: 1,
      unitCost: '10.00',
      salePrice: '30.00',
      ...extra
    }) as never
  const count = async (cat: UUID) =>
    Number(
      (
        await ds.query(
          `SELECT count(*) AS n FROM product_models WHERE category_id=$1`,
          [cat]
        )
      )[0].n
    )

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ProductModelMergeTypeOrmEntity
    ]))
    repo = new ProductModelTypeOrmRepository(
      ds.getRepository(ProductModelTypeOrmEntity)
    )
    const categoryRepo = {
      findById: async () => ({
        name: { getValue: () => 'Anéis' },
        code: 'ANEI'
      })
    }
    resolver = new ProductEntryResolver(
      repo,
      categoryRepo as never,
      { log: () => undefined } as never
    )
  })
  afterAll(async () => drop?.())

  it('reaproveita o modelo existente (outra caixa e acento) na mesma categoria', async () => {
    const first = await resolver.resolve(entry('Anel Solitário', catA))
    const again = await resolver.resolve(entry('anel SOLITARIO', catA))
    expect(again.modelId).toBe(first.modelId)
    expect(await count(catA)).toBe(1)
  })

  it('categoria diferente cria outro modelo', async () => {
    const a = await resolver.resolve(entry('Anel Solitário', catA))
    const b = await resolver.resolve(entry('Anel Solitário', catB))
    expect(b.modelId).not.toBe(a.modelId)
    expect(await count(catB)).toBe(1)
  })

  it('cinco resoluções simultâneas de um nome novo geram um só modelo', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        resolver.resolve(entry('Colar Gota', catA))
      )
    )
    expect(new Set(results.map((r) => r.modelId)).size).toBe(1)
    const rows = await ds.query(
      `SELECT count(*)::int AS n FROM product_models WHERE identity_key='colar gota' AND category_id=$1`,
      [catA]
    )
    expect(rows[0].n).toBe(1)
  })

  it('modelId explícito continua valendo', async () => {
    const a = await resolver.resolve(entry('Anel Solitário', catA))
    const viaId = await resolver.resolve(
      entry('outro nome qualquer', catA, { modelId: a.modelId })
    )
    expect(viaId.modelId).toBe(a.modelId)
  })

  it('renomear para um nome que já existe na categoria dá conflito (não 500)', async () => {
    const other = await repo.create(
      new ProductModel(
        randomUUID() as UUID,
        new ModelName('Pulseira Fina'),
        catA,
        new Currency('10.00'),
        ProductModelStatus.USED,
        new Description(''),
        new ImageURL('https://x.test/a.png')
      )
    )
    other.name = new ModelName('anel solitario')
    await expect(repo.update(other)).rejects.toBeInstanceOf(ConflictException)
  })

  const newModel = (name: string, cat: UUID) =>
    new ProductModel(
      randomUUID() as UUID,
      new ModelName(name),
      cat,
      new Currency('10.00'),
      ProductModelStatus.USED,
      new Description(''),
      new ImageURL('https://x.test/a.png')
    )

  it('quem perde a corrida recebe o modelo vencedor (nunca null)', async () => {
    const winner = await repo.create(newModel('Gargantilha Lua', catA))
    // simula a corrida: a primeira consulta ainda não enxergava o vencedor
    jest.spyOn(repo, 'findByIdentity').mockResolvedValueOnce(null)
    const loser = await repo.findOrCreate(newModel('gargantilha lua', catA))
    expect(loser).not.toBeNull()
    expect(loser.id).toBe(winner.id)
    expect(await count(catA)).toBeGreaterThan(0)
  })

  it('colisão de slug entre categorias não derruba: tenta de novo com outro slug', async () => {
    const a = await repo.create(newModel('Tiara Sol', catA))
    jest.spyOn(repo, 'existsBySlug').mockResolvedValueOnce(false)
    const b = await repo.findOrCreate(newModel('Tiara Sol', catB))
    expect(b.id).not.toBe(a.id)
    expect(b.slug?.getValue()).not.toBe(a.slug?.getValue())
  })

  it('slug de modelo unido não é reaproveitado por outro modelo', async () => {
    await ds.query(
      `INSERT INTO product_model_merges (old_id, old_slug, kept_id) VALUES ($1,'bracelete-lua-2',$2)`,
      [randomUUID(), randomUUID()]
    )
    const first = await repo.create(newModel('Bracelete Lua', catA))
    await repo.create(newModel('Bracelete Lua', catB)).then((m) => {
      expect(first.slug?.getValue()).toBe('bracelete-lua')
      // o próximo candidato seria bracelete-lua-2, que é slug antigo
      expect(m.slug?.getValue()).toBe('bracelete-lua-3')
    })
  })
})
