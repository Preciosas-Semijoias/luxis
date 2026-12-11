import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import {
  addModel,
  addSupplier,
  buildSpecsUseCases,
  specsEntities
} from './specs-fixture'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Combinado por modelo e fornecedor (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let uc: ReturnType<typeof buildSpecsUseCases>

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb(specsEntities))
    uc = buildSpecsUseCases(ds)
  })
  afterAll(async () => drop?.())

  it('cria, lista (com nome do fornecedor), atualiza a mesma linha e remove', async () => {
    const model = await addModel(ds)
    const supplier = await addSupplier(ds, 'Banho Ouro')
    const created = await uc.upsertSpec.execute(model, supplier, {
      agreedWeightG: 2.5,
      agreedPlatingMilesimos: 3,
      agreedBaseMetal: 'BRASS' as never,
      weightTolerancePct: 4
    })
    expect(created).toMatchObject({
      modelId: model,
      supplierId: supplier,
      supplierName: 'Banho Ouro',
      agreedWeightG: 2.5,
      agreedPlatingMilesimos: 3,
      agreedBaseMetal: 'BRASS',
      weightTolerancePct: 4
    })
    const again = await uc.upsertSpec.execute(model, supplier, {
      agreedWeightG: 2.6
    })
    expect(again.id).toBe(created.id)
    expect(again.agreedWeightG).toBe(2.6)
    // campo omitido mantém; null limpa
    expect(again.agreedPlatingMilesimos).toBe(3)
    const cleared = await uc.upsertSpec.execute(model, supplier, {
      agreedPlatingMilesimos: null
    })
    expect(cleared.agreedPlatingMilesimos).toBeNull()
    expect(cleared.weightTolerancePct).toBe(4)
    expect(await uc.listSpecs.execute(model)).toHaveLength(1)
    await uc.deleteSpec.execute(model, supplier)
    expect(await uc.listSpecs.execute(model)).toHaveLength(0)
    await expect(uc.deleteSpec.execute(model, supplier)).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  it('tolerância padrão 5 quando não informada', async () => {
    const model = await addModel(ds)
    const supplier = await addSupplier(ds)
    const r = await uc.upsertSpec.execute(model, supplier, {
      agreedWeightG: 1
    })
    expect(r.weightTolerancePct).toBe(5)
  })

  it('valida: negativo, tolerância fora de 0-100, metal fora da lista, casas decimais (422)', async () => {
    const model = await addModel(ds)
    const supplier = await addSupplier(ds)
    const bad: object[] = [
      { agreedWeightG: -1 },
      { agreedPlatingMilesimos: -0.5 },
      { weightTolerancePct: -1 },
      { weightTolerancePct: 100.5 },
      { agreedBaseMetal: 'GOLD' },
      { agreedWeightG: 1.2345 },
      { agreedPlatingMilesimos: 1.25 },
      { agreedWeightG: 1000000 }
    ]
    for (const body of bad) {
      await expect(
        uc.upsertSpec.execute(model, supplier, body as never)
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
    }
    await expect(
      uc.upsertSpec.execute(model, supplier, { weightTolerancePct: 0 })
    ).resolves.toMatchObject({ weightTolerancePct: 0 })
    await expect(
      uc.upsertSpec.execute(model, supplier, { weightTolerancePct: 100 })
    ).resolves.toMatchObject({ weightTolerancePct: 100 })
  })

  it('modelo ou fornecedor inexistente: 404', async () => {
    const model = await addModel(ds)
    const supplier = await addSupplier(ds)
    await expect(
      uc.upsertSpec.execute(randomUUID() as never, supplier, {})
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      uc.upsertSpec.execute(model, randomUUID() as never, {})
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})
