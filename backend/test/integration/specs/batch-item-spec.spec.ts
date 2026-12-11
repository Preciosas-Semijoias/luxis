import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { DeleteSupplierUseCase } from '@/modules/supplier/application/use-cases/delete-supplier.use-case'
import { DeleteBatchUseCase } from '@/modules/batch/application/use-cases/delete-batch.use-case'
import { SupplierTypeOrmRepository } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.repository'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ShipmentTypeOrmEntity } from '@/shared/infra/persistence/typeorm/shipment/shipment.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import {
  addBatch,
  addModel,
  addProduct,
  addSupplier,
  buildSpecsUseCases,
  specsEntities
} from './specs-fixture'

const d = pgEnabled ? describe : describe.skip

d('Conferência do item do lote (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let uc: ReturnType<typeof buildSpecsUseCases>

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ...specsEntities,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      ShipmentTypeOrmEntity
    ]))
    uc = buildSpecsUseCases(ds)
  })
  afterAll(async () => drop?.())

  const setup = async (agreed: object | null = { agreedWeightG: 2 }) => {
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await addModel(ds)
    await addProduct(ds, batch, model)
    await addProduct(ds, batch, model)
    if (agreed) await uc.upsertSpec.execute(model, supplier, agreed)
    return { supplier, batch, model }
  }
  const itemOf = async (batch: string, model: string) =>
    (await uc.getItems.execute(batch as never)).find(
      (i) => i.modelId === model
    )!
  const rows = async (batch: string) =>
    (
      await ds.query(`SELECT * FROM batch_item_specs WHERE batch_id=$1`, [
        batch
      ])
    ).length

  it('item sem registro algum devolve NOT_CONFERRED, com a contagem e o combinado vigente', async () => {
    const { batch, model } = await setup()
    const item = await itemOf(batch, model)
    expect(item.pieceCount).toBe(2)
    expect(item.evaluation.status).toBe('NOT_CONFERRED')
    expect(item.conferredAt).toBeNull()
    expect(item.agreedWeightG).toBe(2)
    expect(await rows(batch)).toBe(0)
  })

  it('PUT cria a cópia do combinado vigente; segunda chamada atualiza a mesma linha', async () => {
    const { batch, model } = await setup({
      agreedWeightG: 2,
      agreedBaseMetal: 'BRASS',
      weightTolerancePct: 3
    })
    const first = await uc.upsertItem.execute(batch as never, model, {
      measuredAvgWeightG: 2.1
    })
    expect(first).toMatchObject({
      agreedWeightG: 2,
      agreedBaseMetal: 'BRASS',
      tolerancePct: 3,
      measuredAvgWeightG: 2.1,
      effectiveAvgWeightG: 2.1
    })
    expect(first.conferredAt).toBeInstanceOf(Date)
    expect(first.evaluation.status).toBe('WITHIN')
    const second = await uc.upsertItem.execute(batch as never, model, {
      declaredBaseMetal: 'ZAMAC' as never,
      reportRef: 'Laudo 12'
    })
    expect(await rows(batch)).toBe(1)
    expect(second.measuredAvgWeightG).toBe(2.1) // omitido mantém
    expect(second.reportRef).toBe('Laudo 12')
    expect(second.evaluation.status).toBe('OUT')
    expect(second.evaluation.criteria.metal).toBe('OUT')
  })

  it('mudar ou apagar o combinado cadastrado depois não altera a cópia nem a evaluation do lote', async () => {
    const { batch, model, supplier } = await setup({
      agreedWeightG: 2,
      agreedPlatingMilesimos: 3
    })
    const before = await uc.upsertItem.execute(batch as never, model, {
      measuredAvgWeightG: 1.95,
      declaredPlatingMilesimos: 3
    })
    expect(before.evaluation.status).toBe('WITHIN')
    await uc.upsertSpec.execute(model, supplier, {
      agreedWeightG: 5,
      agreedPlatingMilesimos: 9,
      weightTolerancePct: 0
    })
    expect(await itemOf(batch, model)).toEqual(before)
    // nova gravação do item (outro campo) também não reescreve a cópia
    const after = await uc.upsertItem.execute(batch as never, model, {
      reportRef: 'x'
    })
    expect(after).toMatchObject({
      agreedWeightG: 2,
      agreedPlatingMilesimos: 3,
      tolerancePct: 5
    })
    expect(after.evaluation.status).toBe('WITHIN')
    await uc.deleteSpec.execute(model, supplier)
    expect((await itemOf(batch, model)).agreedWeightG).toBe(2)
  })

  it('peso por peça muda o peso efetivo; troca fica fora, LOST e SOLD contam; null volta ao padrão', async () => {
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await addModel(ds)
    await uc.upsertSpec.execute(model, supplier, { agreedWeightG: 2 })
    const p1 = await addProduct(ds, batch, model, 'IN_STOCK')
    const p2 = await addProduct(ds, batch, model, 'LOST')
    await addProduct(ds, batch, model, 'SOLD')
    const born = await addProduct(ds, batch, model, 'IN_STOCK', 100)
    const orig = await addProduct(ds, batch, model, 'LOST')
    await ds.query(
      `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, exchange_product_id, opened_by)
       VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'CLOSED', $3, $4)`,
      [randomUUID(), orig, born, randomUUID()]
    )
    // 4 contáveis (p1, p2, SOLD, orig); troca (born) fora
    await uc.upsertItem.execute(batch as never, model, {
      measuredAvgWeightG: 2
    })
    expect((await itemOf(batch, model)).pieceCount).toBe(4)
    await uc.setWeight.execute(p1, 3)
    await uc.setWeight.execute(p2, 1)
    // (3 + 1 + 2 + 2) / 4 = 2
    expect((await itemOf(batch, model)).effectiveAvgWeightG).toBe(2)
    await uc.setWeight.execute(p1, 4)
    expect((await itemOf(batch, model)).effectiveAvgWeightG).toBe(2.25)
    // peça de troca com peso próprio não entra
    await uc.setWeight.execute(born, 50)
    expect((await itemOf(batch, model)).effectiveAvgWeightG).toBe(2.25)
    await uc.setWeight.execute(p1, null)
    await uc.setWeight.execute(p2, null)
    expect((await itemOf(batch, model)).effectiveAvgWeightG).toBe(2)
    expect(
      (
        await ds.query(`SELECT measured_weight_g FROM products WHERE id=$1`, [
          p1
        ])
      )[0].measured_weight_g
    ).toBeNull()
  })

  it('pesar uma peça congela o combinado mas NÃO confere: conferred_at nulo, NOT_CONFERRED; apagar o lote dá 409 claro', async () => {
    const { batch, model, supplier } = await setup({ agreedWeightG: 2 })
    const [{ id }] = await ds.query(
      `SELECT id FROM products WHERE batch_id=$1 LIMIT 1`,
      [batch]
    )
    await uc.setWeight.execute(id, 1)
    await uc.upsertSpec.execute(model, supplier, { agreedWeightG: 9 })
    const item = await itemOf(batch, model)
    expect(item.agreedWeightG).toBe(2) // cópia congelada
    expect(item.conferredAt).toBeNull()
    expect(item.effectiveAvgWeightG).toBe(1)
    expect(item.evaluation.status).toBe('NOT_CONFERRED')
    const [row] = await ds.query(
      `SELECT conferred_at FROM batch_item_specs WHERE batch_id=$1`,
      [batch]
    )
    expect(row.conferred_at).toBeNull()
    const del = new DeleteBatchUseCase(ds)
    await expect(del.execute(batch as never)).rejects.toBeInstanceOf(
      ConflictException
    )
    await expect(del.execute(batch as never)).rejects.toThrow(
      /especificações registradas/
    )
    // agora o PUT com dado de conferência marca conferred_at e avalia
    const conferred = await uc.upsertItem.execute(batch as never, model, {
      measuredAvgWeightG: 1
    })
    expect(conferred.conferredAt).toBeInstanceOf(Date)
    expect(conferred.evaluation.status).toBe('OUT')
    // PUT só com combinado/tolerância não confere
    const b2 = await setup({ agreedWeightG: 2 })
    const only = await uc.upsertItem.execute(b2.batch as never, b2.model, {
      weightTolerancePct: 1
    })
    expect(only.conferredAt).toBeNull()
    expect(only.evaluation.status).toBe('NOT_CONFERRED')
  })

  it('média efetiva sem padrão do item usa só as peças pesadas', async () => {
    const { batch, model } = await setup({ agreedWeightG: 2 })
    const ids: { id: string }[] = await ds.query(
      `SELECT id FROM products WHERE batch_id=$1`,
      [batch]
    )
    await uc.setWeight.execute(ids[0].id as never, 3)
    expect((await itemOf(batch, model)).effectiveAvgWeightG).toBe(3)
    await uc.upsertItem.execute(batch as never, model, { reportRef: 'L1' })
    expect((await itemOf(batch, model)).effectiveAvgWeightG).toBe(3)
  })

  it('modelo só com peças nascidas de troca: 422 em pt (não 500)', async () => {
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await addModel(ds)
    const orig = await addProduct(ds, batch, model, 'LOST')
    const born = await addProduct(ds, batch, model)
    const other = await addModel(ds, 'Outro 2')
    const otherBorn = await addProduct(ds, batch, other)
    await ds.query(
      `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, exchange_product_id, opened_by)
       VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'CLOSED', $3, $4)`,
      [randomUUID(), orig, otherBorn, randomUUID()]
    )
    await expect(
      uc.upsertItem.execute(batch as never, other, { reportRef: 'x' })
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
    await expect(
      uc.upsertItem.execute(batch as never, other, { reportRef: 'x' })
    ).rejects.toThrow(/peças contáveis/)
    expect(await rows(batch)).toBe(0)
    // pesar a peça de troca não cria linha
    await uc.setWeight.execute(otherBorn, 1)
    expect(await rows(batch)).toBe(0)
    expect(born).toBeDefined()
    expect(model).toBeDefined()
  })

  it('peso por peça: validação (negativo 422) e peça inexistente 404', async () => {
    const { batch, model } = await setup()
    const [{ id }] = await ds.query(
      `SELECT id FROM products WHERE batch_id=$1 LIMIT 1`,
      [batch]
    )
    await expect(uc.setWeight.execute(id, -1)).rejects.toBeInstanceOf(
      UnprocessableEntityException
    )
    await expect(
      uc.setWeight.execute(randomUUID() as never, 1)
    ).rejects.toBeInstanceOf(NotFoundException)
    expect(model).toBeDefined()
  })

  it('validação do item e modelo fora do lote', async () => {
    const { batch, model } = await setup()
    await expect(
      uc.upsertItem.execute(batch as never, model, { measuredAvgWeightG: -1 })
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
    await expect(
      uc.upsertItem.execute(batch as never, model, {
        declaredBaseMetal: 'GOLD' as never
      })
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
    const other = await addModel(ds, 'Outro')
    await expect(
      uc.upsertItem.execute(batch as never, other, {})
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
    await expect(
      uc.upsertItem.execute(randomUUID() as never, model, {})
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('lote com fornecedor inexistente: 422', async () => {
    const batch = await addBatch(ds, randomUUID())
    const model = await addModel(ds)
    await addProduct(ds, batch, model)
    await expect(
      uc.upsertItem.execute(batch as never, model, { measuredAvgWeightG: 1 })
    ).rejects.toBeInstanceOf(UnprocessableEntityException)
    expect(await rows(batch)).toBe(0)
  })

  it('apagar fornecedor com combinado ou com conferência: 409 em pt', async () => {
    const del = new DeleteSupplierUseCase(
      new SupplierTypeOrmRepository(ds.getRepository(SupplierTypeOrmEntity)),
      ds
    )
    const a = await setup({ agreedWeightG: 2 })
    await expect(del.execute(a.supplier)).rejects.toThrow(
      /combinado|conferência/
    )
    await expect(del.execute(a.supplier)).rejects.toBeInstanceOf(
      ConflictException
    )
    // só conferência (combinado removido): ainda 409
    await uc.upsertItem.execute(a.batch as never, a.model, {
      measuredAvgWeightG: 2
    })
    await uc.deleteSpec.execute(a.model, a.supplier)
    await expect(del.execute(a.supplier)).rejects.toBeInstanceOf(
      ConflictException
    )
  })

  it('apagar lote conferido: 409; sem conferência apaga', async () => {
    const del = new DeleteBatchUseCase(ds)
    const a = await setup()
    await uc.upsertItem.execute(a.batch as never, a.model, {
      measuredAvgWeightG: 2
    })
    await expect(del.execute(a.batch as never)).rejects.toBeInstanceOf(
      ConflictException
    )
    await expect(del.execute(a.batch as never)).rejects.toThrow(
      /especificações registradas/
    )
    const b = await setup()
    await del.execute(b.batch as never)
    expect(await rows(b.batch)).toBe(0)
  })
  describe('remover o último peso próprio (M1)', () => {
    const firstPieces = async (batch: string, n: number) =>
      (
        await ds.query(
          `SELECT id FROM products WHERE batch_id=$1 ORDER BY serial_number LIMIT $2`,
          [batch, n]
        )
      ).map((r: { id: string }) => r.id)
    const rows = async (batch: string) =>
      Number(
        (
          await ds.query(
            `SELECT count(*) n FROM batch_item_specs WHERE batch_id=$1`,
            [batch]
          )
        )[0].n
      )

    it('pesar e depois remover apaga a linha sem conferência; o lote volta a poder ser apagado', async () => {
      const { batch } = await setup({ agreedWeightG: 2 })
      const [id] = await firstPieces(batch, 1)
      await uc.setWeight.execute(id, 1.5)
      expect(await rows(batch)).toBe(1)
      await uc.setWeight.execute(id, null)
      expect(await rows(batch)).toBe(0)
      await expect(
        new DeleteBatchUseCase(ds).execute(batch as never)
      ).resolves.not.toThrow()
    })

    it('com outra peça ainda pesada, a linha fica', async () => {
      const { batch } = await setup({ agreedWeightG: 2 })
      const [a, b] = await firstPieces(batch, 2)
      await uc.setWeight.execute(a, 1.5)
      await uc.setWeight.execute(b, 1.6)
      await uc.setWeight.execute(a, null)
      expect(await rows(batch)).toBe(1)
    })

    it('combinado editado à mão no item (sem conferência) não some ao pesar e remover o peso', async () => {
      const { batch, model } = await setup({ agreedWeightG: 2 })
      await uc.upsertItem.execute(batch as never, model, { agreedWeightG: 3 })
      const [a] = await firstPieces(batch, 1)
      await uc.setWeight.execute(a, 1.5)
      await uc.setWeight.execute(a, null)
      expect(await rows(batch)).toBe(1)
      const [row] = await ds.query(
        `SELECT agreed_weight_g, conferred_at FROM batch_item_specs WHERE batch_id=$1`,
        [batch]
      )
      expect(Number(row.agreed_weight_g)).toBe(3)
      expect(row.conferred_at).toBeNull()
    })

    it('tolerância editada à mão também segura a linha', async () => {
      const { batch, model } = await setup({ agreedWeightG: 2 })
      await uc.upsertItem.execute(batch as never, model, {
        weightTolerancePct: 10
      })
      const [a] = await firstPieces(batch, 1)
      await uc.setWeight.execute(a, 1.5)
      await uc.setWeight.execute(a, null)
      expect(await rows(batch)).toBe(1)
    })

    it('null numa peça que não tinha peso próprio não apaga a linha editada', async () => {
      const { batch, model } = await setup({ agreedWeightG: 2 })
      await uc.upsertItem.execute(batch as never, model, { agreedWeightG: 3 })
      const [a] = await firstPieces(batch, 1)
      await uc.setWeight.execute(a, null)
      expect(await rows(batch)).toBe(1)
    })

    it('sem combinado cadastrado, linha criada só pela pesagem (tudo no padrão) ainda é apagada', async () => {
      const { batch } = await setup(null)
      const [a] = await firstPieces(batch, 1)
      await uc.setWeight.execute(a, 1.5)
      expect(await rows(batch)).toBe(1)
      await uc.setWeight.execute(a, null)
      expect(await rows(batch)).toBe(0)
    })

    it('corrida: pesar B enquanto se remove o peso de A não deixa B pesada sem cópia', async () => {
      const { batch, model } = await setup({ agreedWeightG: 2 })
      const [a, b] = await firstPieces(batch, 2)
      await uc.setWeight.execute(a, 1.5)
      // Outra transação segura a linha do item e pesa B; a remoção de A espera por ela.
      const runner = ds.createQueryRunner()
      await runner.connect()
      await runner.startTransaction()
      await runner.query(
        `SELECT 1 FROM batch_item_specs WHERE batch_id=$1 AND model_id=$2 FOR UPDATE`,
        [batch, model]
      )
      await runner.query(
        `UPDATE products SET measured_weight_g = 1.6 WHERE id = $1`,
        [b]
      )
      const removing = uc.setWeight.execute(a, null)
      await new Promise((resolve) => setTimeout(resolve, 400))
      await runner.commitTransaction()
      await runner.release()
      await removing
      expect(await rows(batch)).toBe(1)
      const [{ n }] = await ds.query(
        `SELECT count(*) n FROM products WHERE batch_id=$1 AND measured_weight_g IS NOT NULL`,
        [batch]
      )
      expect(Number(n)).toBe(1)
    })

    it('item com conferência não perde a linha ao remover o peso', async () => {
      const { batch, model } = await setup({ agreedWeightG: 2 })
      const [a] = await firstPieces(batch, 1)
      await uc.setWeight.execute(a, 1.5)
      await uc.upsertItem.execute(batch as never, model, {
        measuredAvgWeightG: 1.9
      })
      await uc.setWeight.execute(a, null)
      expect(await rows(batch)).toBe(1)
    })
  })

  it('peso por peça 0 g é recusado com 422 (negativo também); 0,001 passa e null remove', async () => {
    const { batch } = await setup({ agreedWeightG: 2 })
    const [{ id }] = await ds.query(
      `SELECT id FROM products WHERE batch_id=$1 LIMIT 1`,
      [batch]
    )
    await expect(uc.setWeight.execute(id, 0)).rejects.toBeInstanceOf(
      UnprocessableEntityException
    )
    await expect(uc.setWeight.execute(id, 0)).rejects.toThrow(/maior que 0/)
    await expect(uc.setWeight.execute(id, -1)).rejects.toBeInstanceOf(
      UnprocessableEntityException
    )
    await uc.setWeight.execute(id, 0.001)
    await uc.setWeight.execute(id, null)
  })
})
