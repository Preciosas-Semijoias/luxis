import { NotFoundException } from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { GetSupplierQualitySummaryUseCase } from '@/modules/quality/application/use-cases/get-supplier-quality-summary.use-case'
import { GetModelSupplierComparisonUseCase } from '@/modules/specs/application/use-cases/get-model-supplier-comparison.use-case'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierQualityTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-quality.typeorm-query.repository'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { ItemConferenceTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-conference.typeorm-query.repository'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import {
  addBatch,
  addModel,
  addProduct,
  addSupplier,
  buildSpecsUseCases
} from './specs-fixture'

/**
 * Conjunto conhecido, dois fornecedores no mesmo modelo:
 *  A (combinado 2 g, BRASS): lote A1 10 peças pesadas 1,8 (-10%, FORA);
 *    lote A2 30 peças pesadas 2,0 (0%, dentro). Média ponderada: -2,5%; 1,95 g.
 *  B (combinado 3 g): lote B1 20 peças pesadas 3,3 (+10%, dentro); lote B2
 *    5 peças sem conferência; lote B3 só com uma peça pesada (não confere).
 *  C: combinado cadastrado, nada conferido. D: só ocorrência comum (sem conferência).
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs/comparison --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Comparação de fornecedores e resumo da conferência (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let comparison: GetModelSupplierComparisonUseCase
  let summary: GetSupplierQualitySummaryUseCase
  let model: UUID
  let otherModel: UUID
  let supA: UUID
  let supB: UUID
  let supC: UUID
  let supD: UUID
  const user = randomUUID()

  const pieces = async (batch: UUID, m: UUID, n: number) => {
    const ids: UUID[] = []
    for (let i = 0; i < n; i++) ids.push(await addProduct(ds, batch, m))
    return ids
  }
  const occurrence = async (
    productId: string,
    reason: string,
    status: string
  ) =>
    ds.query(
      `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by, closed_at)
       VALUES ($1, $2, $3::quality_occurrences_reason_enum, 'ARRIVAL', $4::quality_occurrences_status_enum, $5,
               CASE WHEN $4::text = 'CANCELLED' THEN now() END)`,
      [randomUUID(), productId, reason, status, user]
    )

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    const uc = buildSpecsUseCases(ds)
    const conf = new ItemConferenceTypeOrmQueryRepository(ds)
    comparison = new GetModelSupplierComparisonUseCase(conf)
    summary = new GetSupplierQualitySummaryUseCase(
      new SupplierQualityTypeOrmQueryRepository(ds),
      conf
    )
    model = await addModel(ds, 'Brinco Gota')
    otherModel = await addModel(ds, 'Argola')
    supA = await addSupplier(ds, 'Fornecedor A')
    supB = await addSupplier(ds, 'Fornecedor B')
    supC = await addSupplier(ds, 'Fornecedor C')
    supD = await addSupplier(ds, 'Fornecedor D')
    await uc.upsertSpec.execute(model, supA, {
      agreedWeightG: 2,
      agreedBaseMetal: 'BRASS' as never
    })
    await uc.upsertSpec.execute(model, supB, {
      agreedWeightG: 3,
      agreedPlatingMilesimos: 2
    })
    await uc.upsertSpec.execute(model, supC, { agreedWeightG: 1 })

    const a1 = await addBatch(ds, supA)
    const a1p = await pieces(a1, model, 10)
    await uc.upsertItem.execute(a1 as never, model, { measuredAvgWeightG: 1.8 })
    const a2 = await addBatch(ds, supA)
    await pieces(a2, model, 30)
    await uc.upsertItem.execute(a2 as never, model, { measuredAvgWeightG: 2 })
    const b1 = await addBatch(ds, supB)
    await pieces(b1, model, 20)
    await uc.upsertItem.execute(b1 as never, model, { measuredAvgWeightG: 3.3 })
    const b2 = await addBatch(ds, supB)
    await pieces(b2, model, 5)
    const b3 = await addBatch(ds, supB)
    const [b3p] = await pieces(b3, model, 3)
    await uc.setWeight.execute(b3p, 0.1)
    // ocorrência OUT_OF_SPEC de A: uma aberta (conta) e uma cancelada (não conta)
    await occurrence(a1p[0], 'OUT_OF_SPEC', 'OPEN')
    await occurrence(a1p[1], 'OUT_OF_SPEC', 'CANCELLED')
    // outro modelo do fornecedor A não entra na comparação do modelo
    const a3 = await addBatch(ds, supA)
    const [o1] = await pieces(a3, otherModel, 2)
    await occurrence(o1, 'OUT_OF_SPEC', 'OPEN')
    // D: ocorrência comum, sem conferência
    const d1 = await addBatch(ds, supD)
    const [dp] = await pieces(d1, model, 1)
    await occurrence(dp, 'DAMAGE', 'OPEN')
  })
  afterAll(async () => drop?.())

  describe('comparação por modelo', () => {
    it('lista os fornecedores do modelo lado a lado, com média ponderada só dos itens conferidos', async () => {
      const rows = await comparison.execute(model)
      const by = Object.fromEntries(rows.map((r) => [r.supplierName, r]))
      expect(by['Fornecedor A']).toEqual({
        supplierId: supA,
        supplierName: 'Fornecedor A',
        agreedWeightG: 2,
        agreedPlatingMilesimos: null,
        agreedBaseMetal: 'BRASS',
        avgMeasuredWeightG: 1.95,
        weightDeviationPct: -2.5,
        avgAbsWeightDeviationPct: 2.5,
        itemsConferred: 2,
        itemsOutOfSpec: 1,
        outOfSpecOccurrences: 1
      })
      expect(by['Fornecedor B']).toMatchObject({
        agreedWeightG: 3,
        agreedPlatingMilesimos: 2,
        agreedBaseMetal: null,
        avgMeasuredWeightG: 3.3,
        weightDeviationPct: 10,
        avgAbsWeightDeviationPct: 10,
        itemsConferred: 1,
        itemsOutOfSpec: 0,
        outOfSpecOccurrences: 0
      })
    })

    it('fornecedor só com combinado, ou só com lote sem conferência, vem com null e zeros', async () => {
      const rows = await comparison.execute(model)
      const by = Object.fromEntries(rows.map((r) => [r.supplierName, r]))
      expect(by['Fornecedor C']).toMatchObject({
        agreedWeightG: 1,
        avgMeasuredWeightG: null,
        weightDeviationPct: null,
        itemsConferred: 0,
        itemsOutOfSpec: 0
      })
      expect(by['Fornecedor D']).toMatchObject({
        agreedWeightG: null,
        agreedPlatingMilesimos: null,
        agreedBaseMetal: null,
        avgMeasuredWeightG: null,
        weightDeviationPct: null,
        itemsConferred: 0
      })
      expect(rows.map((r) => r.supplierName)).toEqual([
        'Fornecedor A',
        'Fornecedor B',
        'Fornecedor C',
        'Fornecedor D'
      ])
    })

    it('modelo inexistente: 404; modelo sem fornecedor: lista vazia', async () => {
      await expect(comparison.execute(randomUUID() as UUID)).rejects.toThrow(
        NotFoundException
      )
      const lone = await addModel(ds, 'Sem lote')
      expect(await comparison.execute(lone)).toEqual([])
    })

    it('mudar o combinado cadastrado não muda o desvio dos lotes conferidos', async () => {
      const uc = buildSpecsUseCases(ds)
      await uc.upsertSpec.execute(model, supA, { agreedWeightG: 10 })
      const a = (await comparison.execute(model)).find(
        (r) => r.supplierId === supA
      )
      expect(a?.agreedWeightG).toBe(10) // combinado vigente
      expect(a?.weightDeviationPct).toBe(-2.5) // lotes seguem a cópia
      await uc.upsertSpec.execute(model, supA, { agreedWeightG: 2 })
    })
  })

  describe('resumo por fornecedor (aba Qualidade)', () => {
    it('itemsConferred, itemsOutOfSpec e avgWeightDeviationPct ponderado', async () => {
      const rows = await summary.execute()
      const a = rows.find((r) => r.supplierId === supA)
      const b = rows.find((r) => r.supplierId === supB)
      expect(a).toMatchObject({
        occurrences: 1 + 1, // uma OUT_OF_SPEC do modelo e uma do outro modelo (canceladas não contam)
        itemsConferred: 2,
        itemsOutOfSpec: 1,
        avgWeightDeviationPct: -2.5,
        avgAbsWeightDeviationPct: 2.5
      })
      expect(b).toMatchObject({
        occurrences: 0,
        itemsConferred: 1,
        itemsOutOfSpec: 0,
        avgWeightDeviationPct: 10,
        avgAbsWeightDeviationPct: 10
      })
    })

    it('fornecedor sem conferência (só com ocorrência) tem zeros e null', async () => {
      const dRow = (await summary.execute()).find((r) => r.supplierId === supD)
      expect(dRow).toMatchObject({
        occurrences: 1,
        itemsConferred: 0,
        itemsOutOfSpec: 0,
        avgWeightDeviationPct: null
      })
    })

    it('fornecedor sem ocorrência e sem conferência não entra no resumo (como antes)', async () => {
      const rows = await summary.execute()
      expect(rows.find((r) => r.supplierId === supC)).toBeUndefined()
    })

    it('a regra de avaliação é a mesma da conferência: item exatamente na tolerância é dentro', async () => {
      const uc = buildSpecsUseCases(ds)
      const sup = await addSupplier(ds, 'Fornecedor E')
      const m = await addModel(ds, 'Anel E')
      await uc.upsertSpec.execute(m, sup, { agreedWeightG: 2 })
      const b = await addBatch(ds, sup)
      await pieces(b, m, 4)
      await uc.upsertItem.execute(b as never, m, { measuredAvgWeightG: 1.9 }) // -5%: dentro
      const e = (await summary.execute()).find((r) => r.supplierId === sup)
      expect(e).toMatchObject({
        itemsConferred: 1,
        itemsOutOfSpec: 0,
        avgWeightDeviationPct: -5,
        avgAbsWeightDeviationPct: 5
      })
    })
  })
  describe('desvio em módulo (itens em lados opostos)', () => {
    it('+5% e -5% somam 0 no desvio com sinal, mas 5 no absoluto', async () => {
      const uc = buildSpecsUseCases(ds)
      const sup = await addSupplier(ds, 'Fornecedor G')
      const m = await addModel(ds, 'Pulseira G')
      await uc.upsertSpec.execute(m, sup, { agreedWeightG: 2 })
      for (const avg of [2.1, 1.9]) {
        const b = await addBatch(ds, sup)
        await pieces(b, m, 4)
        await uc.upsertItem.execute(b as never, m, { measuredAvgWeightG: avg })
      }
      const row = (await comparison.execute(m)).find(
        (r) => r.supplierId === sup
      )
      expect(row).toMatchObject({
        weightDeviationPct: 0,
        avgAbsWeightDeviationPct: 5
      })
      const s = (await summary.execute()).find((r) => r.supplierId === sup)
      expect(s).toMatchObject({
        avgWeightDeviationPct: 0,
        avgAbsWeightDeviationPct: 5
      })
    })
  })

  describe('item conferido sem peças contáveis (M4)', () => {
    it('fica fora da comparação e do resumo por fornecedor', async () => {
      const uc = buildSpecsUseCases(ds)
      const sup = await addSupplier(ds, 'Fornecedor F')
      const m = await addModel(ds, 'Colar F')
      await uc.upsertSpec.execute(m, sup, { agreedBaseMetal: 'BRASS' as never })
      const b = await addBatch(ds, sup)
      const [born] = await pieces(b, m, 1)
      // conferido com metal errado (OUT) enquanto a única peça ainda conta...
      const item = await uc.upsertItem.execute(b as never, m, {
        declaredBaseMetal: 'ZAMAC' as never
      })
      expect(item.evaluation.status).toBe('OUT')
      // ...e depois ela vira peça de troca (fora do item): sobram 0 contáveis
      const otherBatch = await addBatch(ds, supD)
      const [orig] = await pieces(otherBatch, otherModel, 1)
      await ds.query(
        `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, exchange_product_id, opened_by)
         VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'CLOSED', $3, $4)`,
        [randomUUID(), orig, born, randomUUID()]
      )
      const row = (await comparison.execute(m)).find(
        (r) => r.supplierId === sup
      )
      expect(row).toMatchObject({ itemsConferred: 0, itemsOutOfSpec: 0 })
      const fRow = (await summary.execute()).find((r) => r.supplierId === sup)
      expect(fRow?.itemsConferred ?? 0).toBe(0)
      expect(fRow?.itemsOutOfSpec ?? 0).toBe(0)
      // ...mas o detalhe do lote o mostra, com contagem 0 (a UI diz "sem peças contáveis")
      const detail = (
        await buildSpecsUseCases(ds).getItems.execute(b as never)
      ).find((i) => i.modelId === m)
      expect(detail).toMatchObject({ pieceCount: 0, modelName: 'Colar F' })
      expect(detail?.evaluation.status).toBe('OUT')
    })
  })
})
