import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { DispatchStatus } from '@/modules/quality/domain/enums/dispatch-status.enum'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { CancelSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/cancel-supplier-dispatch.use-case'
import { RemoveOccurrenceFromDispatchUseCase } from '@/modules/quality/application/use-cases/remove-occurrence-from-dispatch.use-case'
import { SerialNumber } from '@/modules/product/domain/value-objects/serial-number.vo'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { AddOccurrencesToDispatchUseCase } from '@/modules/quality/application/use-cases/add-occurrences-to-dispatch.use-case'
import { CancelQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/cancel-quality-occurrence.use-case'
import { CloseSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/close-supplier-dispatch.use-case'
import { CreateSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/create-supplier-dispatch.use-case'
import { DiscardQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/discard-quality-occurrence.use-case'
import { GetSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/get-supplier-dispatch.use-case'
import { ListSupplierDispatchesUseCase } from '@/modules/quality/application/use-cases/list-supplier-dispatches.use-case'
import { ListQualityOccurrencesUseCase } from '@/modules/quality/application/use-cases/list-quality-occurrences.use-case'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { ResolveDispatchItemUseCase } from '@/modules/quality/application/use-cases/resolve-dispatch-item.use-case'
import { SendSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/send-supplier-dispatch.use-case'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { BatchTypeOrmRepository } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.repository'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { SupplierDispatchTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.repository'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('Remessas ao fornecedor e conferência peça a peça (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let openOcc: OpenQualityOccurrenceUseCase
  let cancelOcc: CancelQualityOccurrenceUseCase
  let listOcc: ListQualityOccurrencesUseCase
  let create: CreateSupplierDispatchUseCase
  let add: AddOccurrencesToDispatchUseCase
  let send: SendSupplierDispatchUseCase
  let resolve: ResolveDispatchItemUseCase
  let close: CloseSupplierDispatchUseCase
  let discard: DiscardQualityOccurrenceUseCase
  let getDispatch: GetSupplierDispatchUseCase
  let listDispatches: ListSupplierDispatchesUseCase
  let batchRepo: BatchTypeOrmRepository
  let productRepo: ProductTypeOrmRepository
  let removeItem: RemoveOccurrenceFromDispatchUseCase
  let cancelDispatch: CancelSupplierDispatchUseCase

  const supplierId = randomUUID() as UUID
  const otherSupplierId = randomUUID() as UUID
  const batchId = randomUUID() as UUID
  const otherBatchId = randomUUID() as UUID
  const modelId = randomUUID()
  const user = randomUUID() as UUID
  let serialSeq = 0

  const product = async (
    status: string = ProductStatus.IN_STOCK,
    batch: string = batchId,
    unitCost = 10
  ): Promise<UUID> => {
    const id = randomUUID() as UUID
    serialSeq += 1
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, $5, 30, $6)`,
      [
        id,
        // 999 séries por letra de lote: nunca repete dentro do arquivo
        `1126${String.fromCharCode(65 + (Math.floor(serialSeq / 999) % 26))}-BR-BGO-${String((serialSeq % 999) + 1).padStart(3, '0')}`,
        modelId,
        batch,
        unitCost,
        status
      ]
    )
    return id
  }
  /** Peça em estoque + ocorrência aberta (peça em QUARANTINE). */
  const occurrence = async (
    batch: string = batchId,
    unitCost = 10
  ): Promise<{ productId: UUID; occurrenceId: UUID }> => {
    const productId = await product(ProductStatus.IN_STOCK, batch, unitCost)
    const result = await openOcc.execute(
      {
        productId,
        reason: QualityReason.DAMAGE,
        origin: QualityOrigin.ARRIVAL
      },
      user
    )
    return { productId, occurrenceId: result.id }
  }
  const statusOf = async (id: string): Promise<string> =>
    (await ds.query(`SELECT status FROM products WHERE id=$1`, [id]))[0].status
  const occRow = async (id: string) =>
    (await ds.query(`SELECT * FROM quality_occurrences WHERE id=$1`, [id]))[0]
  const items = (dispatchId: string) =>
    ds.query(
      `SELECT * FROM supplier_dispatch_items WHERE dispatch_id=$1 ORDER BY id`,
      [dispatchId]
    )
  const dispatchRow = async (id: string) =>
    (await ds.query(`SELECT * FROM supplier_dispatches WHERE id=$1`, [id]))[0]
  const newDispatch = async (supplier: UUID = supplierId) =>
    (await create.execute({ supplierId: supplier }, user)).id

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
    for (const [id, name] of [
      [supplierId, 'Fornecedor A'],
      [otherSupplierId, 'Fornecedor B']
    ]) {
      await ds.query(
        `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
        [id, name]
      )
    }
    await ds.query(
      `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-11-13')`,
      [batchId, supplierId]
    )
    await ds.query(
      `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-11-14')`,
      [otherBatchId, otherSupplierId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Brinco Gota', 'brinco gota', $2, 30, 'x', 'brinco-gota')`,
      [modelId, randomUUID()]
    )
    const occRepo = new QualityOccurrenceTypeOrmRepository(
      ds.getRepository(QualityOccurrenceTypeOrmEntity)
    )
    const dispatchRepo = new SupplierDispatchTypeOrmRepository(
      ds.getRepository(SupplierDispatchTypeOrmEntity)
    )
    const reader = new SupplierDispatchReader(dispatchRepo, occRepo)
    openOcc = new OpenQualityOccurrenceUseCase(occRepo)
    cancelOcc = new CancelQualityOccurrenceUseCase(occRepo)
    listOcc = new ListQualityOccurrencesUseCase(occRepo)
    create = new CreateSupplierDispatchUseCase(dispatchRepo, reader)
    add = new AddOccurrencesToDispatchUseCase(dispatchRepo, reader)
    send = new SendSupplierDispatchUseCase(dispatchRepo, reader)
    resolve = new ResolveDispatchItemUseCase(dispatchRepo, reader)
    close = new CloseSupplierDispatchUseCase(dispatchRepo, reader)
    discard = new DiscardQualityOccurrenceUseCase(occRepo)
    getDispatch = new GetSupplierDispatchUseCase(reader)
    listDispatches = new ListSupplierDispatchesUseCase(reader)
    batchRepo = new BatchTypeOrmRepository(ds.getRepository(BatchTypeOrmEntity))
    productRepo = new ProductTypeOrmRepository(
      ds.getRepository(ProductTypeOrmEntity)
    )
    removeItem = new RemoveOccurrenceFromDispatchUseCase(dispatchRepo, reader)
    cancelDispatch = new CancelSupplierDispatchUseCase(dispatchRepo, reader)
  })
  afterAll(async () => drop?.())

  describe('criar e montar a remessa', () => {
    it('cria remessa OPEN do fornecedor e monta com ocorrências OPEN em QUARANTINE', async () => {
      const dispatch = await create.execute(
        { supplierId, notes: 'Primeira' },
        user
      )
      expect(dispatch).toMatchObject({
        supplierId,
        supplierName: 'Fornecedor A',
        status: DispatchStatus.OPEN,
        notes: 'Primeira',
        itemCount: 0
      })
      const a = await occurrence()
      const b = await occurrence()
      const detail = await add.execute(dispatch.id, {
        occurrenceIds: [a.occurrenceId, b.occurrenceId]
      })
      expect(detail.itemCount).toBe(2)
      expect(detail.items.map((i) => i.occurrence.id).sort()).toEqual(
        [a.occurrenceId, b.occurrenceId].sort()
      )
      expect(detail.items.every((i) => i.sentAt === null)).toBe(true)
      expect(await statusOf(a.productId)).toBe(ProductStatus.QUARANTINE)
    })

    it('fornecedor inexistente: 404', async () => {
      await expect(
        create.execute({ supplierId: randomUUID() as UUID }, user)
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('Review Focus 2: peças de dois fornecedores são recusadas e nada entra', async () => {
      const id = await newDispatch()
      const mine = await occurrence()
      const theirs = await occurrence(otherBatchId)
      await expect(
        add.execute(id, {
          occurrenceIds: [mine.occurrenceId, theirs.occurrenceId]
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
      expect(await items(id)).toHaveLength(0)
      await expect(
        add.execute(id, { occurrenceIds: [theirs.occurrenceId] })
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
    })

    it('recusa ocorrência que não está OPEN (CLOSED/CANCELLED) com 409', async () => {
      const id = await newDispatch()
      const cancelled = await occurrence()
      await cancelOcc.execute(cancelled.occurrenceId)
      await expect(
        add.execute(id, { occurrenceIds: [cancelled.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
      const lost = await occurrence()
      await discard.execute(lost.occurrenceId)
      await expect(
        add.execute(id, { occurrenceIds: [lost.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
      expect(await items(id)).toHaveLength(0)
    })

    it('recusa ocorrência OPEN cuja peça saiu da quarentena (estado inconsistente)', async () => {
      const id = await newDispatch()
      const o = await occurrence()
      await ds.query(`UPDATE products SET status='IN_STOCK' WHERE id=$1`, [
        o.productId
      ])
      await expect(
        add.execute(id, { occurrenceIds: [o.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
    })

    it('ocorrência inexistente: 404; lista vazia: 422; remessa inexistente: 404', async () => {
      const id = await newDispatch()
      await expect(
        add.execute(id, { occurrenceIds: [randomUUID() as UUID] })
      ).rejects.toBeInstanceOf(NotFoundException)
      await expect(
        add.execute(id, { occurrenceIds: [] })
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
      const o = await occurrence()
      await expect(
        add.execute(randomUUID() as UUID, { occurrenceIds: [o.occurrenceId] })
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('a mesma ocorrência não entra em duas remessas não encerradas nem duas vezes na mesma', async () => {
      const first = await newDispatch()
      const second = await newDispatch()
      const o = await occurrence()
      await add.execute(first, { occurrenceIds: [o.occurrenceId] })
      await expect(
        add.execute(second, { occurrenceIds: [o.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
      await expect(
        add.execute(first, { occurrenceIds: [o.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
      expect(await items(first)).toHaveLength(1)
      expect(await items(second)).toHaveLength(0)
    })

    it('ids repetidos no mesmo pedido entram uma vez só', async () => {
      const id = await newDispatch()
      const o = await occurrence()
      const detail = await add.execute(id, {
        occurrenceIds: [o.occurrenceId, o.occurrenceId]
      })
      expect(detail.itemCount).toBe(1)
    })

    it('remessa que não está OPEN não recebe ocorrências (409)', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      await add.execute(id, { occurrenceIds: [a.occurrenceId] })
      await send.execute(id)
      const b = await occurrence()
      await expect(
        add.execute(id, { occurrenceIds: [b.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
    })

    it('cancelar a ocorrência de uma remessa OPEN tira o item da remessa', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      const b = await occurrence()
      await add.execute(id, {
        occurrenceIds: [a.occurrenceId, b.occurrenceId]
      })
      await cancelOcc.execute(a.occurrenceId)
      expect(await items(id)).toHaveLength(1)
      const detail = await send.execute(id)
      expect(detail.itemCount).toBe(1)
    })
  })

  describe('enviar', () => {
    it('Review Focus 2: remessa vazia não pode ser enviada', async () => {
      const id = await newDispatch()
      await expect(send.execute(id)).rejects.toBeInstanceOf(
        UnprocessableEntityException
      )
      expect((await dispatchRow(id)).status).toBe(DispatchStatus.OPEN)
    })

    it('envia: itens ganham sent_at, peças vão a AT_SUPPLIER, remessa SENT', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      const b = await occurrence()
      await add.execute(id, { occurrenceIds: [a.occurrenceId, b.occurrenceId] })
      const detail = await send.execute(id)
      expect(detail.status).toBe(DispatchStatus.SENT)
      expect(detail.sentAt).not.toBeNull()
      expect(detail.items.every((i) => i.sentAt !== null)).toBe(true)
      expect(await statusOf(a.productId)).toBe(ProductStatus.AT_SUPPLIER)
      expect(await statusOf(b.productId)).toBe(ProductStatus.AT_SUPPLIER)
      // sent_at vem do relógio do banco: diferença desprezível
      const [{ diff }] = await ds.query(
        `SELECT abs(extract(epoch FROM (timezone('UTC', now()) - sent_at))) AS diff FROM supplier_dispatches WHERE id=$1`,
        [id]
      )
      expect(Number(diff)).toBeLessThan(60)
    })

    it('enviar duas vezes: 409', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      await add.execute(id, { occurrenceIds: [a.occurrenceId] })
      await send.execute(id)
      await expect(send.execute(id)).rejects.toBeInstanceOf(ConflictException)
    })

    it('transacional: falha no meio do envio não deixa estado parcial', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      const b = await occurrence()
      await add.execute(id, { occurrenceIds: [a.occurrenceId, b.occurrenceId] })
      // b fica inconsistente (ocorrência cancelada por fora, item permanece)
      await ds.query(
        `UPDATE quality_occurrences SET status='CANCELLED' WHERE id=$1`,
        [b.occurrenceId]
      )
      await expect(send.execute(id)).rejects.toBeInstanceOf(ConflictException)
      expect((await dispatchRow(id)).status).toBe(DispatchStatus.OPEN)
      expect(await statusOf(a.productId)).toBe(ProductStatus.QUARANTINE)
      const rows = await items(id)
      expect(
        rows.every((r: { sent_at: Date | null }) => r.sent_at === null)
      ).toBe(true)
    })
  })

  describe('resolver peça a peça', () => {
    /** Remessa enviada com uma ocorrência de custo `unitCost`. */
    const sent = async (unitCost = 10) => {
      const id = await newDispatch()
      const o = await occurrence(batchId, unitCost)
      await add.execute(id, { occurrenceIds: [o.occurrenceId] })
      const detail = await send.execute(id)
      return { dispatchId: id, itemId: detail.items[0].id, ...o }
    }

    it('REBATHED: peça volta a IN_STOCK, ocorrência CLOSED, custo = rebathCost', async () => {
      const s = await sent()
      const result = await resolve.execute(s.itemId, {
        outcome: QualityOutcome.REBATHED,
        rebathCost: 4.5
      })
      expect(result.occurrence).toMatchObject({
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.REBATHED,
        rebathCost: 4.5,
        supplierCost: 4.5
      })
      expect(result.returnedAt).not.toBeNull()
      expect(await statusOf(s.productId)).toBe(ProductStatus.IN_STOCK)
      expect((await occRow(s.occurrenceId)).closed_at).not.toBeNull()
    })

    it('REBATHED sem custo: padrão 0', async () => {
      const s = await sent()
      const result = await resolve.execute(s.itemId, {
        outcome: QualityOutcome.REBATHED
      })
      expect(result.occurrence.rebathCost).toBe(0)
      expect(result.occurrence.supplierCost).toBe(0)
    })

    it('rebathCost negativo é recusado (422) e nada muda', async () => {
      const s = await sent()
      await expect(
        resolve.execute(s.itemId, {
          outcome: QualityOutcome.REBATHED,
          rebathCost: -1
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
      expect(await statusOf(s.productId)).toBe(ProductStatus.AT_SUPPLIER)
      expect((await occRow(s.occurrenceId)).status).toBe(OccurrenceStatus.OPEN)
    })

    it('Review Focus 4: reembolso total dá custo 0 e a peça vai a LOST', async () => {
      const s = await sent(10)
      const result = await resolve.execute(s.itemId, {
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 10
      })
      expect(result.occurrence).toMatchObject({
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 10,
        supplierCost: 0
      })
      expect(await statusOf(s.productId)).toBe(ProductStatus.LOST)
    })

    it('reembolso parcial: custo = unit_cost - reembolso', async () => {
      const s = await sent(10)
      const result = await resolve.execute(s.itemId, {
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 4
      })
      expect(result.occurrence.supplierCost).toBe(6)
    })

    it('Review Focus 4: reembolso maior que o custo é recusado; sem reembolso ou negativo também', async () => {
      const s = await sent(10)
      for (const refundAmount of [10.01, -1, undefined]) {
        await expect(
          resolve.execute(s.itemId, {
            outcome: QualityOutcome.REFUNDED,
            refundAmount
          })
        ).rejects.toBeInstanceOf(UnprocessableEntityException)
      }
      expect(await statusOf(s.productId)).toBe(ProductStatus.AT_SUPPLIER)
      expect((await occRow(s.occurrenceId)).status).toBe(OccurrenceStatus.OPEN)
      expect((await items(s.dispatchId))[0].returned_at).toBeNull()
    })

    it('reembolso zero é aceito (perda total do custo)', async () => {
      const s = await sent(10)
      const result = await resolve.execute(s.itemId, {
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 0
      })
      expect(result.occurrence.supplierCost).toBe(10)
    })

    it('UNRESOLVED_LOSS: peça LOST e custo = unit_cost', async () => {
      const s = await sent(12)
      const result = await resolve.execute(s.itemId, {
        outcome: QualityOutcome.UNRESOLVED_LOSS
      })
      expect(result.occurrence.supplierCost).toBe(12)
      expect(await statusOf(s.productId)).toBe(ProductStatus.LOST)
    })

    it('Review Focus 4: troca cria peça nova (modelo, lote, custo, preço), original LOST, custo 0', async () => {
      const s = await sent(10)
      await ds.query(`UPDATE products SET serial_number=$2 WHERE id=$1`, [
        s.productId,
        '1126A-BR-BGO-004'
      ])
      const result = await resolve.execute(s.itemId, {
        outcome: QualityOutcome.EXCHANGED
      })
      expect(result.occurrence).toMatchObject({
        outcome: QualityOutcome.EXCHANGED,
        supplierCost: 0,
        status: OccurrenceStatus.CLOSED
      })
      expect(await statusOf(s.productId)).toBe(ProductStatus.LOST)
      const occ = await occRow(s.occurrenceId)
      expect(occ.exchange_product_id).not.toBeNull()
      const [novo] = await ds.query(`SELECT * FROM products WHERE id=$1`, [
        occ.exchange_product_id
      ])
      const [original] = await ds.query(`SELECT * FROM products WHERE id=$1`, [
        s.productId
      ])
      expect(novo.id).not.toBe(original.id)
      expect(novo.serial_number).not.toBe(original.serial_number)
      expect(novo.serial_number).toMatch(
        /^[0-9]{4}[A-Z]-[A-Z]{2}-[A-Z]{2,4}-[0-9]{3}$/
      )
      expect(novo.serial_number.startsWith('1126A-BR-BGO-')).toBe(true)
      expect(SerialNumber.isValid(novo.serial_number)).toBe(true)
      // carrega pelo repositório real de produtos (o VO valida ao ler)
      const loaded = await productRepo.findById(occ.exchange_product_id)
      expect(loaded?.serialNumber.getValue()).toBe(novo.serial_number)
      const inBatch = await productRepo.findByBatchId(original.batch_id)
      expect(inBatch.length).toBeGreaterThan(1)
      expect(novo).toMatchObject({
        model_id: original.model_id,
        batch_id: original.batch_id,
        status: ProductStatus.IN_STOCK
      })
      expect(Number(novo.unit_cost)).toBe(Number(original.unit_cost))
      expect(Number(novo.sale_price)).toBe(Number(original.sale_price))
    })

    it('série original fora do padrão: troca recusada com 422 e nada muda', async () => {
      const s = await sent()
      await ds.query(
        `UPDATE products SET serial_number='SN-ANTIGA' WHERE id=$1`,
        [s.productId]
      )
      const countBefore = (
        await ds.query(`SELECT count(*)::int AS n FROM products`)
      )[0].n
      await expect(
        resolve.execute(s.itemId, { outcome: QualityOutcome.EXCHANGED })
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
      expect(await statusOf(s.productId)).toBe(ProductStatus.AT_SUPPLIER)
      const occ = await occRow(s.occurrenceId)
      expect(occ.status).toBe(OccurrenceStatus.OPEN)
      expect(occ.exchange_product_id).toBeNull()
      expect((await items(s.dispatchId))[0].returned_at).toBeNull()
      expect(
        (await ds.query(`SELECT count(*)::int AS n FROM products`))[0].n
      ).toBe(countBefore)
      // segue resolvível por outro desfecho
      await resolve.execute(s.itemId, {
        outcome: QualityOutcome.UNRESOLVED_LOSS
      })
    })

    it('trocas seguidas no mesmo lote geram números de série distintos', async () => {
      const serials = new Set<string>()
      for (let i = 0; i < 3; i++) {
        const s = await sent()
        await ds.query(`UPDATE products SET serial_number=$2 WHERE id=$1`, [
          s.productId,
          '1126B-BR-BGO-001'
        ])
        await resolve.execute(s.itemId, { outcome: QualityOutcome.EXCHANGED })
        const occ = await occRow(s.occurrenceId)
        const [novo] = await ds.query(
          `SELECT serial_number FROM products WHERE id=$1`,
          [occ.exchange_product_id]
        )
        serials.add(novo.serial_number)
      }
      expect(serials.size).toBe(3)
    })

    it('Review Focus 4: troca não gera perda em dobro (custo do fornecedor 0 na listagem)', async () => {
      const s = await sent(10)
      await resolve.execute(s.itemId, { outcome: QualityOutcome.EXCHANGED })
      const [row] = await listOcc
        .execute({ supplierId })
        .then((rows) => rows.filter((r) => r.id === s.occurrenceId))
      expect(row.supplierCost).toBe(0)
    })

    it('Review Focus 4: troca não altera contagem nem custo do lote nos totais de compra', async () => {
      const batch = randomUUID() as UUID
      await ds.query(
        `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-10-01')`,
        [batch, supplierId]
      )
      const ids: UUID[] = []
      for (let i = 0; i < 3; i++)
        ids.push(await product(ProductStatus.IN_STOCK, batch, 20))
      const totalsOf = async () => {
        const summary = (await batchRepo.findSummaries()).find(
          (b) => b.id === batch
        )
        return { summary }
      }
      const before = (await totalsOf()).summary
      expect(before).toMatchObject({ totalItems: 3, totalCost: '60.00' })

      const dispatchId = await newDispatch()
      const opened = await openOcc.execute(
        {
          productId: ids[0],
          reason: QualityReason.TARNISH,
          origin: QualityOrigin.LATER
        },
        user
      )
      await add.execute(dispatchId, { occurrenceIds: [opened.id] })
      const detail = await send.execute(dispatchId)
      await resolve.execute(detail.items[0].id, {
        outcome: QualityOutcome.EXCHANGED
      })

      // a peça nova existe no lote
      const [{ n }] = await ds.query(
        `SELECT count(*)::int AS n FROM products WHERE batch_id=$1`,
        [batch]
      )
      expect(n).toBe(4)
      // mas os totais de compra continuam iguais
      const after = (await totalsOf()).summary
      expect(after).toMatchObject({ totalItems: 3, totalCost: '60.00' })
      // paginação ordena pelo custo de compra (60 < 70), sem contar a peça de troca (80)
      const rival = randomUUID() as UUID
      await ds.query(
        `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-10-02')`,
        [rival, supplierId]
      )
      await product(ProductStatus.IN_STOCK, rival, 70)
      const paged = await batchRepo.findPage({
        sort: 'totalCost:desc',
        limit: 500
      } as never)
      const order = paged.items.map((b) => b.id)
      expect(order.indexOf(rival)).toBeLessThan(order.indexOf(batch))
    })

    it('resolver o mesmo item duas vezes: 409 e nada muda na segunda', async () => {
      const s = await sent()
      await resolve.execute(s.itemId, {
        outcome: QualityOutcome.REBATHED,
        rebathCost: 2
      })
      await expect(
        resolve.execute(s.itemId, { outcome: QualityOutcome.UNRESOLVED_LOSS })
      ).rejects.toBeInstanceOf(ConflictException)
      expect(await statusOf(s.productId)).toBe(ProductStatus.IN_STOCK)
      expect((await occRow(s.occurrenceId)).outcome).toBe(
        QualityOutcome.REBATHED
      )
    })

    it('resolução simultânea do mesmo item: uma vence, a outra é 409, e nasce exatamente UMA peça de troca', async () => {
      const s = await sent()
      const [{ before }] = await ds.query(
        `SELECT count(*)::int AS before FROM products WHERE batch_id=$1`,
        [batchId]
      )
      const results = await Promise.allSettled([
        resolve.execute(s.itemId, { outcome: QualityOutcome.EXCHANGED }),
        resolve.execute(s.itemId, { outcome: QualityOutcome.EXCHANGED })
      ])
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const failed = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected'
      )
      expect(failed).toHaveLength(1)
      expect(failed[0].reason).toBeInstanceOf(ConflictException)
      const [{ after }] = await ds.query(
        `SELECT count(*)::int AS after FROM products WHERE batch_id=$1`,
        [batchId]
      )
      expect(after).toBe(before + 1)
      const occ = await occRow(s.occurrenceId)
      expect(occ.exchange_product_id).not.toBeNull()
      expect(occ.outcome).toBe(QualityOutcome.EXCHANGED)
      expect(await statusOf(s.productId)).toBe(ProductStatus.LOST)
      expect(await statusOf(occ.exchange_product_id)).toBe(
        ProductStatus.IN_STOCK
      )
      expect(
        (
          await ds.query(
            `SELECT count(*)::int AS n FROM quality_occurrences WHERE exchange_product_id=$1`,
            [occ.exchange_product_id]
          )
        )[0].n
      ).toBe(1)
    })

    it('item inexistente: 404; item de remessa não enviada/encerrada: 409', async () => {
      await expect(
        resolve.execute(randomUUID() as UUID, {
          outcome: QualityOutcome.REBATHED
        })
      ).rejects.toBeInstanceOf(NotFoundException)
      // remessa OPEN: item sem envio
      const id = await newDispatch()
      const o = await occurrence()
      const detail = await add.execute(id, { occurrenceIds: [o.occurrenceId] })
      await expect(
        resolve.execute(detail.items[0].id, {
          outcome: QualityOutcome.REBATHED
        })
      ).rejects.toBeInstanceOf(ConflictException)
    })

    it('transacional: falha ao criar a peça da troca desfaz tudo', async () => {
      const s = await sent()
      await ds.query(`
        CREATE OR REPLACE FUNCTION fail_product_insert() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'falha simulada'; END; $$ LANGUAGE plpgsql`)
      await ds.query(
        `CREATE TRIGGER trg_fail_product_insert BEFORE INSERT ON products
         FOR EACH ROW EXECUTE FUNCTION fail_product_insert()`
      )
      try {
        await expect(
          resolve.execute(s.itemId, { outcome: QualityOutcome.EXCHANGED })
        ).rejects.toThrow()
      } finally {
        await ds.query(`DROP TRIGGER trg_fail_product_insert ON products`)
      }
      expect(await statusOf(s.productId)).toBe(ProductStatus.AT_SUPPLIER)
      const occ = await occRow(s.occurrenceId)
      expect(occ.status).toBe(OccurrenceStatus.OPEN)
      expect(occ.outcome).toBeNull()
      expect(occ.exchange_product_id).toBeNull()
      expect((await items(s.dispatchId))[0].returned_at).toBeNull()
    })
  })

  describe('Review Focus 3: 10 enviadas, 7 voltam, 3 pendentes', () => {
    it('fechar não perde as 3; reenviar numa remessa nova mantém os dias do primeiro envio', async () => {
      const first = await newDispatch()
      const occs: { productId: UUID; occurrenceId: UUID }[] = []
      for (let i = 0; i < 10; i++) occs.push(await occurrence())
      await add.execute(first, {
        occurrenceIds: occs.map((o) => o.occurrenceId)
      })
      const sentDetail = await send.execute(first)
      expect(sentDetail.itemCount).toBe(10)
      const itemOf = new Map(
        sentDetail.items.map((i) => [i.occurrence.id, i.id])
      )
      // o primeiro envio foi há 20 dias
      await ds.query(
        `UPDATE supplier_dispatch_items SET sent_at = timezone('UTC', now()) - interval '20 days' WHERE dispatch_id=$1`,
        [first]
      )
      for (const o of occs.slice(0, 7)) {
        await resolve.execute(itemOf.get(o.occurrenceId) as UUID, {
          outcome: QualityOutcome.REBATHED,
          rebathCost: 1
        })
      }
      const closed = await close.execute(first)
      expect(closed).toMatchObject({
        status: DispatchStatus.CLOSED,
        itemCount: 10,
        returnedCount: 7,
        pendingCount: 3
      })
      expect(closed.closedAt).not.toBeNull()
      const pending = occs.slice(7)
      for (const o of pending) {
        expect(await statusOf(o.productId)).toBe(ProductStatus.AT_SUPPLIER)
        expect((await occRow(o.occurrenceId)).status).toBe(
          OccurrenceStatus.OPEN
        )
      }
      for (const o of occs.slice(0, 7)) {
        expect(await statusOf(o.productId)).toBe(ProductStatus.IN_STOCK)
      }
      // pendentes ainda contam 20 dias na listagem
      const rows = await listOcc.execute({ status: OccurrenceStatus.OPEN })
      for (const o of pending) {
        expect(rows.find((r) => r.id === o.occurrenceId)?.daysAtSupplier).toBe(
          20
        )
      }

      // reenvio numa remessa nova (peças AT_SUPPLIER, fora de remessa aberta)
      const second = await newDispatch()
      const resend = await add.execute(second, {
        occurrenceIds: pending.map((o) => o.occurrenceId)
      })
      expect(resend.itemCount).toBe(3)
      // não pode entrar em outra remessa não encerrada ao mesmo tempo
      const third = await newDispatch()
      await expect(
        add.execute(third, { occurrenceIds: [pending[0].occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
      await send.execute(second)

      const secondItems = await items(second)
      expect(secondItems).toHaveLength(3)
      const firstItems = await ds.query(
        `SELECT * FROM supplier_dispatch_items WHERE dispatch_id=$1 AND occurrence_id = ANY($2::uuid[])`,
        [first, pending.map((o) => o.occurrenceId)]
      )
      for (const old of firstItems) {
        const novo = secondItems.find(
          (i: { occurrence_id: string }) =>
            i.occurrence_id === old.occurrence_id
        )
        // o item novo tem o próprio sent_at (agora); o antigo segue com o de 20 dias
        expect(new Date(novo.sent_at).getTime()).toBeGreaterThan(
          new Date(old.sent_at).getTime() + 19 * 86400000
        )
      }
      const after = await listOcc.execute({ status: OccurrenceStatus.OPEN })
      for (const o of pending) {
        expect(after.find((r) => r.id === o.occurrenceId)?.daysAtSupplier).toBe(
          20
        )
        expect(await statusOf(o.productId)).toBe(ProductStatus.AT_SUPPLIER)
      }

      // resolver pelo item novo; o item antigo (remessa fechada) não resolve
      const oldItemId = firstItems[0].id
      await expect(
        resolve.execute(oldItemId, { outcome: QualityOutcome.UNRESOLVED_LOSS })
      ).rejects.toBeInstanceOf(ConflictException)
      const secondDetail = await getDispatch.execute(second)
      for (const item of secondDetail.items) {
        await resolve.execute(item.id, {
          outcome: QualityOutcome.UNRESOLVED_LOSS
        })
      }
      const closedSecond = await close.execute(second)
      expect(closedSecond).toMatchObject({ returnedCount: 3, pendingCount: 0 })
      for (const o of pending) {
        expect(await statusOf(o.productId)).toBe(ProductStatus.LOST)
      }
    })

    it('fechar remessa que não foi enviada, ou já fechada: 409', async () => {
      const open = await newDispatch()
      await expect(close.execute(open)).rejects.toBeInstanceOf(
        ConflictException
      )
      const o = await occurrence()
      await add.execute(open, { occurrenceIds: [o.occurrenceId] })
      await send.execute(open)
      await close.execute(open)
      await expect(close.execute(open)).rejects.toBeInstanceOf(
        ConflictException
      )
      await expect(close.execute(randomUUID() as UUID)).rejects.toBeInstanceOf(
        NotFoundException
      )
    })

    it('reenvio a remessa de outro fornecedor é recusado (peça AT_SUPPLIER pendente)', async () => {
      const first = await newDispatch()
      const o = await occurrence()
      await add.execute(first, { occurrenceIds: [o.occurrenceId] })
      await send.execute(first)
      await close.execute(first)
      const wrong = await newDispatch(otherSupplierId)
      await expect(
        add.execute(wrong, { occurrenceIds: [o.occurrenceId] })
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
    })

    it('peça AT_SUPPLIER ainda em remessa SENT não pode ir a outra remessa', async () => {
      const first = await newDispatch()
      const o = await occurrence()
      await add.execute(first, { occurrenceIds: [o.occurrenceId] })
      await send.execute(first)
      const second = await newDispatch()
      await expect(
        add.execute(second, { occurrenceIds: [o.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
    })
  })

  describe('sair de uma remessa OPEN', () => {
    it('remover item: ocorrência segue OPEN/QUARANTINE e pode ir a outra remessa', async () => {
      const first = await newDispatch()
      const a = await occurrence()
      const b = await occurrence()
      await add.execute(first, {
        occurrenceIds: [a.occurrenceId, b.occurrenceId]
      })
      const detail = await removeItem.execute(first, a.occurrenceId)
      expect(detail.itemCount).toBe(1)
      expect(await statusOf(a.productId)).toBe(ProductStatus.QUARANTINE)
      expect((await occRow(a.occurrenceId)).status).toBe(OccurrenceStatus.OPEN)
      const second = await newDispatch()
      const moved = await add.execute(second, {
        occurrenceIds: [a.occurrenceId]
      })
      expect(moved.itemCount).toBe(1)
      expect((await send.execute(first)).itemCount).toBe(1)
    })

    it('remover: item inexistente 404; remessa SENT ou CLOSED 409; remessa inexistente 404', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      await expect(
        removeItem.execute(id, a.occurrenceId)
      ).rejects.toBeInstanceOf(NotFoundException)
      await add.execute(id, { occurrenceIds: [a.occurrenceId] })
      await expect(
        removeItem.execute(randomUUID() as UUID, a.occurrenceId)
      ).rejects.toBeInstanceOf(NotFoundException)
      await send.execute(id)
      await expect(
        removeItem.execute(id, a.occurrenceId)
      ).rejects.toBeInstanceOf(ConflictException)
      await close.execute(id)
      await expect(
        removeItem.execute(id, a.occurrenceId)
      ).rejects.toBeInstanceOf(ConflictException)
      expect(await items(id)).toHaveLength(1)
      expect(await statusOf(a.productId)).toBe(ProductStatus.AT_SUPPLIER)
    })

    it('cancelar remessa OPEN vazia', async () => {
      const id = await newDispatch()
      const result = await cancelDispatch.execute(id)
      expect(result.status).toBe(DispatchStatus.CANCELLED)
      expect(result.closedAt).not.toBeNull()
      await expect(send.execute(id)).rejects.toBeInstanceOf(ConflictException)
    })

    it('cancelar remessa OPEN com itens: itens somem, ocorrências e peças seguem, ocorrências livres para outra remessa; remessa cancelada não envia nem recebe', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      const b = await occurrence()
      await add.execute(id, {
        occurrenceIds: [a.occurrenceId, b.occurrenceId]
      })
      const result = await cancelDispatch.execute(id)
      expect(result).toMatchObject({
        status: DispatchStatus.CANCELLED,
        itemCount: 0
      })
      expect(await items(id)).toHaveLength(0)
      for (const o of [a, b]) {
        expect(await statusOf(o.productId)).toBe(ProductStatus.QUARANTINE)
        expect((await occRow(o.occurrenceId)).status).toBe(
          OccurrenceStatus.OPEN
        )
      }
      await expect(send.execute(id)).rejects.toBeInstanceOf(ConflictException)
      await expect(
        add.execute(id, { occurrenceIds: [a.occurrenceId] })
      ).rejects.toBeInstanceOf(ConflictException)
      const other = await newDispatch()
      expect(
        (
          await add.execute(other, {
            occurrenceIds: [a.occurrenceId, b.occurrenceId]
          })
        ).itemCount
      ).toBe(2)
      await expect(cancelDispatch.execute(id)).rejects.toBeInstanceOf(
        ConflictException
      )
    })

    it('cancelar remessa SENT ou CLOSED: 409 e nada muda; inexistente 404', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      await add.execute(id, { occurrenceIds: [a.occurrenceId] })
      await send.execute(id)
      await expect(cancelDispatch.execute(id)).rejects.toBeInstanceOf(
        ConflictException
      )
      await close.execute(id)
      await expect(cancelDispatch.execute(id)).rejects.toBeInstanceOf(
        ConflictException
      )
      expect((await dispatchRow(id)).status).toBe(DispatchStatus.CLOSED)
      expect(await items(id)).toHaveLength(1)
      await expect(
        cancelDispatch.execute(randomUUID() as UUID)
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('cancelar remessa e enviar ao mesmo tempo: só uma vence', async () => {
      const id = await newDispatch()
      const a = await occurrence()
      await add.execute(id, { occurrenceIds: [a.occurrenceId] })
      const results = await Promise.allSettled([
        send.execute(id),
        cancelDispatch.execute(id)
      ])
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const status = (await dispatchRow(id)).status
      expect([DispatchStatus.SENT, DispatchStatus.CANCELLED]).toContain(status)
      expect(await items(id)).toHaveLength(status === 'SENT' ? 1 : 0)
    })
  })

  describe('perda direta', () => {
    it('UNRESOLVED_LOSS sem remessa: peça LOST, ocorrência CLOSED, custo = unit_cost', async () => {
      const o = await occurrence(batchId, 15)
      const result = await discard.execute(o.occurrenceId)
      expect(result).toMatchObject({
        status: OccurrenceStatus.CLOSED,
        outcome: QualityOutcome.UNRESOLVED_LOSS,
        supplierCost: 15
      })
      expect(await statusOf(o.productId)).toBe(ProductStatus.LOST)
      expect((await occRow(o.occurrenceId)).closed_at).not.toBeNull()
    })

    it('recusa ocorrência inexistente (404), já fechada, cancelada ou peça fora de QUARANTINE (409)', async () => {
      await expect(
        discard.execute(randomUUID() as UUID)
      ).rejects.toBeInstanceOf(NotFoundException)
      const a = await occurrence()
      await discard.execute(a.occurrenceId)
      await expect(discard.execute(a.occurrenceId)).rejects.toBeInstanceOf(
        ConflictException
      )
      const b = await occurrence()
      await cancelOcc.execute(b.occurrenceId)
      await expect(discard.execute(b.occurrenceId)).rejects.toBeInstanceOf(
        ConflictException
      )
      // peça já no fornecedor: perda direta não vale (resolve-se pela remessa)
      const c = await occurrence()
      const id = await newDispatch()
      await add.execute(id, { occurrenceIds: [c.occurrenceId] })
      await send.execute(id)
      await expect(discard.execute(c.occurrenceId)).rejects.toBeInstanceOf(
        ConflictException
      )
      expect(await statusOf(c.productId)).toBe(ProductStatus.AT_SUPPLIER)
    })

    it('perda direta de ocorrência numa remessa OPEN tira o item da remessa', async () => {
      const id = await newDispatch()
      const o = await occurrence()
      await add.execute(id, { occurrenceIds: [o.occurrenceId] })
      await discard.execute(o.occurrenceId)
      expect(await items(id)).toHaveLength(0)
    })
  })

  describe('leitura', () => {
    it('lista remessas com contagens e filtros; detalhe traz itens e dias', async () => {
      const id = await newDispatch(otherSupplierId)
      const o = await occurrence(otherBatchId)
      await add.execute(id, { occurrenceIds: [o.occurrenceId] })
      const only = await listDispatches.execute({
        supplierId: otherSupplierId,
        status: DispatchStatus.OPEN
      })
      expect(only.every((r) => r.supplierId === otherSupplierId)).toBe(true)
      expect(only.find((r) => r.id === id)).toMatchObject({
        itemCount: 1,
        returnedCount: 0,
        pendingCount: 1,
        status: DispatchStatus.OPEN
      })
      const detail = await getDispatch.execute(id)
      expect(detail.items).toHaveLength(1)
      expect(detail.items[0].occurrence.supplierName).toBe('Fornecedor B')
      await expect(
        getDispatch.execute(randomUUID() as UUID)
      ).rejects.toBeInstanceOf(NotFoundException)
    })
  })
})
