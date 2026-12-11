import { randomUUID, UUID } from 'crypto'
import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { Product } from '@/modules/product/domain/entities/product.entity'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { DeleteProductUseCase } from '@/modules/product/application/use-cases/delete-product.use-case'
import { UpdateProductUseCase } from '@/modules/product/application/use-cases/update-product.use-case'
import { AddOccurrencesToDispatchUseCase } from '@/modules/quality/application/use-cases/add-occurrences-to-dispatch.use-case'
import { CloseSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/close-supplier-dispatch.use-case'
import { CreateSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/create-supplier-dispatch.use-case'
import { GetSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/get-supplier-dispatch.use-case'
import { GetSupplierQualitySummaryUseCase } from '@/modules/quality/application/use-cases/get-supplier-quality-summary.use-case'
import { ListQualityOccurrencesUseCase } from '@/modules/quality/application/use-cases/list-quality-occurrences.use-case'
import { ListSupplierDispatchesUseCase } from '@/modules/quality/application/use-cases/list-supplier-dispatches.use-case'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { ResolveDispatchItemUseCase } from '@/modules/quality/application/use-cases/resolve-dispatch-item.use-case'
import { SendSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/send-supplier-dispatch.use-case'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { DeleteSupplierUseCase } from '@/modules/supplier/application/use-cases/delete-supplier.use-case'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.repository'
import { ItemConferenceTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/specs/item-conference.typeorm-query.repository'
import { SupplierQualityTypeOrmQueryRepository } from '@/shared/infra/persistence/typeorm/quality/supplier-quality.typeorm-query.repository'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { ShipmentTypeOrmEntity } from '@/shared/infra/persistence/typeorm/shipment/shipment.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { SupplierTypeOrmRepository } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.repository'

/**
 * Menores adiados da parte 2 (ocorrências de qualidade e rebanho), Postgres real:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/minors --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

d('menores da parte 2 (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let openOcc: OpenQualityOccurrenceUseCase
  let create: CreateSupplierDispatchUseCase
  let add: AddOccurrencesToDispatchUseCase
  let send: SendSupplierDispatchUseCase
  let resolve: ResolveDispatchItemUseCase
  let close: CloseSupplierDispatchUseCase
  let getDispatch: GetSupplierDispatchUseCase
  let listDispatches: ListSupplierDispatchesUseCase
  let delProduct: DeleteProductUseCase
  let delSupplier: DeleteSupplierUseCase
  let updateProduct: UpdateProductUseCase
  let summary: GetSupplierQualitySummaryUseCase
  const user = randomUUID() as UUID
  const modelId = randomUUID()
  let serial = 0

  const supplier = async (name = 'Fornecedor') => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
      [id, name]
    )
    return id
  }
  const batch = async (supplierId: string) => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-08-01')`,
      [id, supplierId]
    )
    return id
  }
  const product = async (batchId: string, status = 'IN_STOCK', cost = 20) => {
    const id = randomUUID() as UUID
    serial += 1
    // 999 séries por letra de lote: nunca repete dentro do arquivo
    const letter = String.fromCharCode(65 + (Math.floor(serial / 999) % 26))
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, $5, 60, $6)`,
      [
        id,
        `0826${letter}-BR-BGO-${String((serial % 999) + 1).padStart(3, '0')}`,
        modelId,
        batchId,
        cost,
        status
      ]
    )
    return id
  }
  const open = (productId: UUID) =>
    openOcc.execute(
      {
        productId,
        reason: QualityReason.DAMAGE,
        origin: QualityOrigin.ARRIVAL
      },
      user
    )
  const count = async (sql: string, args: unknown[] = []) =>
    Number((await ds.query(sql, args))[0].n)
  const statusOf = async (id: string) =>
    (await ds.query(`SELECT status FROM products WHERE id=$1`, [id]))[0].status
  const settled = <T>(p: Promise<T>) => {
    const box = { done: false }
    p.then(
      () => (box.done = true),
      () => (box.done = true)
    )
    return box
  }
  /** Peça em estoque -> ocorrência -> remessa enviada, pronta para conferir. */
  const sent = async (batchId: UUID, supplierId: UUID, cost = 20) => {
    const productId = await product(batchId, 'IN_STOCK', cost)
    const occ = await open(productId)
    const dispatch = await create.execute({ supplierId }, user)
    await add.execute(dispatch.id, { occurrenceIds: [occ.id] })
    const detail = await send.execute(dispatch.id)
    return {
      productId,
      occurrenceId: occ.id,
      dispatchId: dispatch.id,
      itemId: detail.items[0].id
    }
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      ShipmentTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    await ds.query(
      `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Brinco', 'brinco', $2, 30, 'x', 'brinco')`,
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
    create = new CreateSupplierDispatchUseCase(dispatchRepo, reader)
    add = new AddOccurrencesToDispatchUseCase(dispatchRepo, reader)
    send = new SendSupplierDispatchUseCase(dispatchRepo, reader)
    resolve = new ResolveDispatchItemUseCase(dispatchRepo, reader)
    close = new CloseSupplierDispatchUseCase(dispatchRepo, reader)
    getDispatch = new GetSupplierDispatchUseCase(reader)
    listDispatches = new ListSupplierDispatchesUseCase(reader)
    const productRepo = new ProductTypeOrmRepository(
      ds.getRepository(ProductTypeOrmEntity)
    )
    delProduct = new DeleteProductUseCase(productRepo, ds)
    delSupplier = new DeleteSupplierUseCase(
      new SupplierTypeOrmRepository(ds.getRepository(SupplierTypeOrmEntity)),
      ds
    )
    updateProduct = new UpdateProductUseCase(productRepo)
    summary = new GetSupplierQualitySummaryUseCase(
      new SupplierQualityTypeOrmQueryRepository(ds),
      new ItemConferenceTypeOrmQueryRepository(ds)
    )
  })
  afterAll(async () => drop?.())

  describe('M3: peça reservada por romaneio ou venda pendente', () => {
    it.each(['PENDING', 'APPROVED'])(
      'romaneio %s com a peça: 409, peça segue IN_STOCK e sem ocorrência',
      async (status) => {
        const b = await batch(await supplier())
        const p = await product(b)
        await ds.query(
          `INSERT INTO shipments (id, reseller_id, product_ids, status) VALUES ($1, $2, $3, $4)`,
          [randomUUID(), randomUUID(), [p], status]
        )
        await expect(open(p)).rejects.toBeInstanceOf(ConflictException)
        await expect(open(p)).rejects.toThrow(/romaneio/)
        expect(await statusOf(p)).toBe('IN_STOCK')
        expect(
          await count(
            `SELECT count(*) n FROM quality_occurrences WHERE product_id=$1`,
            [p]
          )
        ).toBe(0)
      }
    )

    it('romaneio cancelado não segura a peça', async () => {
      const b = await batch(await supplier())
      const p = await product(b)
      await ds.query(
        `INSERT INTO shipments (id, reseller_id, product_ids, status) VALUES ($1, $2, $3, 'CANCELLED')`,
        [randomUUID(), randomUUID(), [p]]
      )
      await expect(open(p)).resolves.toBeDefined()
      expect(await statusOf(p)).toBe('QUARANTINE')
    })

    it('venda pendente com a peça: 409; venda cancelada não segura', async () => {
      const b = await batch(await supplier())
      const held = await product(b)
      const free = await product(b)
      const sale = (p: string, status: string) =>
        ds.query(
          `INSERT INTO sales (id, reseller_id, product_ids, sale_date, total_amount, payment_method, number_installments, installments_interval, status)
           VALUES ($1, $2, $3, '2026-08-01', 60, 'CASH', 1, 30, $4)`,
          [randomUUID(), randomUUID(), [p], status]
        )
      await sale(held, 'PENDING')
      await sale(free, 'CANCELLED')
      await expect(open(held)).rejects.toBeInstanceOf(ConflictException)
      await expect(open(held)).rejects.toThrow(/venda/)
      expect(await statusOf(held)).toBe('IN_STOCK')
      await expect(open(free)).resolves.toBeDefined()
    })
  })

  describe('fornecedor apagado em paralelo com a abertura', () => {
    it('abrir ocorrência espera a trava do fornecedor e falha com 422 se ele sumiu', async () => {
      const s = await supplier()
      const b = await batch(s)
      const p = await product(b)
      const tx = ds.createQueryRunner()
      await tx.connect()
      await tx.startTransaction()
      try {
        await tx.query(`SELECT id FROM suppliers WHERE id=$1 FOR UPDATE`, [s])
        const opening = open(p)
        const box = settled(opening)
        await sleep(300)
        expect(box.done).toBe(false) // esperando o fornecedor, não passou por cima
        await tx.query(`DELETE FROM suppliers WHERE id=$1`, [s])
        await tx.commitTransaction()
        await expect(opening).rejects.toBeInstanceOf(
          UnprocessableEntityException
        )
      } finally {
        await tx.release()
      }
      expect(await statusOf(p)).toBe('IN_STOCK')
    })

    it('apagar fornecedor espera uma abertura em andamento e depois recusa com 409', async () => {
      const s = await supplier()
      const b = await batch(s)
      const p = await product(b)
      const tx = ds.createQueryRunner()
      await tx.connect()
      await tx.startTransaction()
      try {
        // a abertura em andamento segura o fornecedor (FOR SHARE) até confirmar
        await tx.query(`SELECT id FROM suppliers WHERE id=$1 FOR SHARE`, [s])
        const deleting = delSupplier.execute(s)
        const box = settled(deleting)
        await sleep(300)
        expect(box.done).toBe(false)
        await tx.query(`UPDATE products SET status='QUARANTINE' WHERE id=$1`, [
          p
        ])
        await tx.query(
          `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by)
           VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'OPEN', $3)`,
          [randomUUID(), p, user]
        )
        await tx.commitTransaction()
        await expect(deleting).rejects.toBeInstanceOf(ConflictException)
      } finally {
        await tx.release()
      }
      expect(
        await count(`SELECT count(*) n FROM suppliers WHERE id=$1`, [s])
      ).toBe(1)
    })

    it('criar remessa para fornecedor apagado no meio: 404 (não 500 de FK)', async () => {
      const s = await supplier()
      const tx = ds.createQueryRunner()
      await tx.connect()
      await tx.startTransaction()
      try {
        await tx.query(`SELECT id FROM suppliers WHERE id=$1 FOR UPDATE`, [s])
        const creating = create.execute({ supplierId: s }, user)
        const box = settled(creating)
        await sleep(300)
        expect(box.done).toBe(false)
        await tx.query(`DELETE FROM suppliers WHERE id=$1`, [s])
        await tx.commitTransaction()
        await expect(creating).rejects.toBeInstanceOf(NotFoundException)
      } finally {
        await tx.release()
      }
    })
  })

  describe('delete-product atômico', () => {
    it('ocorrência aberta entre a leitura e o delete: 409 e a peça continua', async () => {
      const b = await batch(await supplier())
      const p = await product(b)
      const tx = ds.createQueryRunner()
      await tx.connect()
      await tx.startTransaction()
      try {
        await tx.query(`SELECT id FROM products WHERE id=$1 FOR UPDATE`, [p])
        const deleting = delProduct.execute(p)
        const box = settled(deleting)
        await sleep(300)
        expect(box.done).toBe(false)
        await tx.query(`UPDATE products SET status='QUARANTINE' WHERE id=$1`, [
          p
        ])
        await tx.query(
          `INSERT INTO quality_occurrences (id, product_id, reason, origin, status, opened_by)
           VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', 'OPEN', $3)`,
          [randomUUID(), p, user]
        )
        await tx.commitTransaction()
        await expect(deleting).rejects.toBeInstanceOf(ConflictException)
      } finally {
        await tx.release()
      }
      expect(
        await count(`SELECT count(*) n FROM products WHERE id=$1`, [p])
      ).toBe(1)
    })
  })

  describe('resumo por fornecedor removido', () => {
    it('ocorrência de fornecedor que sumiu entra como "Fornecedor removido"', async () => {
      const s = await supplier('Vai sumir')
      const b = await batch(s)
      const p = await product(b, 'IN_STOCK', 40)
      await open(p)
      await ds.query(`DELETE FROM suppliers WHERE id=$1`, [s]) // sem FK em batches
      const rows = await summary.execute()
      const row = rows.find((r) => r.supplierId === s)
      expect(row).toMatchObject({
        supplierName: 'Fornecedor removido',
        occurrences: 1,
        openCount: 1
      })
    })
  })

  describe('addOccurrences: item parado em remessa cancelada', () => {
    it('item que sobrou numa remessa CANCELLED não bloqueia a ocorrência', async () => {
      const s = await supplier()
      const b = await batch(s)
      const p = await product(b)
      const occ = await open(p)
      const cancelled = randomUUID()
      await ds.query(
        `INSERT INTO supplier_dispatches (id, supplier_id, status, created_by) VALUES ($1, $2, 'CANCELLED', $3)`,
        [cancelled, s, user]
      )
      await ds.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id) VALUES ($1, $2, $3)`,
        [randomUUID(), cancelled, occ.id]
      )
      const fresh = await create.execute({ supplierId: s }, user)
      const detail = await add.execute(fresh.id, { occurrenceIds: [occ.id] })
      expect(detail.itemCount).toBe(1)
    })
  })

  describe('mensagens de conferência e estados em português', () => {
    it('item ainda não enviado não diz "já conferido"', async () => {
      const s = await supplier()
      const b = await batch(s)
      const x = await sent(b, s)
      await ds.query(
        `UPDATE supplier_dispatch_items SET sent_at = NULL WHERE id=$1`,
        [x.itemId]
      )
      await expect(
        resolve.execute(x.itemId, { outcome: QualityOutcome.REBATHED })
      ).rejects.toThrow(/ainda não foi enviado/)
    })

    it('item de fato conferido diz "já foi conferido"', async () => {
      const s = await supplier()
      const b = await batch(s)
      const x = await sent(b, s)
      await ds.query(
        `UPDATE supplier_dispatch_items SET returned_at = now() WHERE id=$1`,
        [x.itemId]
      )
      await expect(
        resolve.execute(x.itemId, { outcome: QualityOutcome.REBATHED })
      ).rejects.toThrow(/já foi conferido/)
    })

    it('409 de abrir ocorrência fala "vendida", não SOLD', async () => {
      const b = await batch(await supplier())
      const p = await product(b, 'SOLD')
      const err = await open(p).catch((e: Error) => e)
      expect(err).toBeInstanceOf(ConflictException)
      expect((err as Error).message).toMatch(/vendida/)
      expect((err as Error).message).not.toMatch(/SOLD|IN_STOCK|[A-Z]{4,}/)
    })

    it('409 de cancelar/descartar/conferir com a peça em outro estado não mostra enum cru', async () => {
      const s = await supplier()
      const b = await batch(s)
      const x = await sent(b, s)
      await ds.query(`UPDATE products SET status='LOST' WHERE id=$1`, [
        x.productId
      ])
      const err = await resolve
        .execute(x.itemId, { outcome: QualityOutcome.REBATHED })
        .catch((e: Error) => e)
      expect((err as Error).message).toMatch(/perdida/)
      expect((err as Error).message).not.toMatch(/AT_SUPPLIER|LOST/)
    })
  })

  describe('M1: pendência resolvida em outra remessa', () => {
    it('item antigo da remessa FECHADA reflete a conferência feita na remessa de reenvio', async () => {
      const s = await supplier()
      const b = await batch(s)
      const x = await sent(b, s)
      await close.execute(x.dispatchId) // fecha com a peça ainda pendente
      const before = await listDispatches.execute({ supplierId: s })
      expect(before.find((r) => r.id === x.dispatchId)?.pendingCount).toBe(1)

      const second = await create.execute({ supplierId: s }, user)
      await add.execute(second.id, { occurrenceIds: [x.occurrenceId] })
      const detail = await send.execute(second.id)
      await resolve.execute(detail.items[0].id, {
        outcome: QualityOutcome.REBATHED,
        rebathCost: 3
      })

      const after = await listDispatches.execute({ supplierId: s })
      expect(after.find((r) => r.id === x.dispatchId)).toMatchObject({
        pendingCount: 0,
        returnedCount: 1
      })
      const old = await getDispatch.execute(x.dispatchId)
      expect(old.items[0].returnedAt).not.toBeNull()
    })
  })

  describe('M2: editar peça sem regravar o estado nem o custo de perda', () => {
    it('unit_cost de peça LOST não muda (409); preço de venda sim', async () => {
      const b = await batch(await supplier())
      const p = await product(b, 'LOST', 20)
      await expect(
        updateProduct.execute(p, { unitCost: '99.00' })
      ).rejects.toBeInstanceOf(ConflictException)
      await expect(
        updateProduct.execute(p, { unitCost: '99.00' })
      ).rejects.toThrow(/perdida/)
      expect(
        Number(
          (await ds.query(`SELECT unit_cost FROM products WHERE id=$1`, [p]))[0]
            .unit_cost
        )
      ).toBe(20)
      // mesmo custo (formulário reenvia tudo) + novo preço: permitido
      await updateProduct.execute(p, { unitCost: '20.00', salePrice: '77.00' })
      expect(
        Number(
          (
            await ds.query(`SELECT sale_price FROM products WHERE id=$1`, [p])
          )[0].sale_price
        )
      ).toBe(77)
    })

    it('editar o preço não desfaz uma quarentena aberta no meio (só as colunas editadas são gravadas)', async () => {
      const b = await batch(await supplier())
      const p = await product(b, 'IN_STOCK', 20)
      const productRepo = new ProductTypeOrmRepository(
        ds.getRepository(ProductTypeOrmEntity)
      )
      const stale = (await productRepo.findById(p))!
      await open(p) // a peça vai para QUARANTINE depois da leitura
      await productRepo.update(
        new Product(
          stale.id,
          stale.serialNumber,
          stale.modelId,
          stale.batchId,
          stale.unitCost,
          new Currency('88.00'),
          stale.status
        )
      )
      expect(await statusOf(p)).toBe('QUARANTINE')
    })
  })

  describe('T4: sent_at (timestamp sem fuso) não depende do TimeZone da sessão', () => {
    /** Casos de uso ligados a UMA conexão com o TimeZone da sessão já ajustado. */
    const session = async (zone: string) => {
      const qr = ds.createQueryRunner()
      await qr.connect()
      await qr.query(`SET TIME ZONE '${zone}'`)
      const occRepo = new QualityOccurrenceTypeOrmRepository(
        qr.manager.getRepository(QualityOccurrenceTypeOrmEntity)
      )
      const dispatchRepo = new SupplierDispatchTypeOrmRepository(
        qr.manager.getRepository(SupplierDispatchTypeOrmEntity)
      )
      const reader = new SupplierDispatchReader(dispatchRepo, occRepo)
      return {
        send: new SendSupplierDispatchUseCase(dispatchRepo, reader),
        list: new ListQualityOccurrencesUseCase(occRepo),
        summary: new GetSupplierQualitySummaryUseCase(
          new SupplierQualityTypeOrmQueryRepository({
            query: (sql: string, params?: unknown[]) => qr.query(sql, params)
          } as never),
          new ItemConferenceTypeOrmQueryRepository({
            query: (sql: string, params?: unknown[]) => qr.query(sql, params)
          } as never)
        ),
        release: () => qr.release()
      }
    }
    const waiting = async (supplierId: UUID) => {
      const b = await batch(supplierId)
      const occ = await open(await product(b))
      const dispatch = await create.execute({ supplierId }, user)
      await add.execute(dispatch.id, { occurrenceIds: [occ.id] })
      return { occurrenceId: occ.id, dispatchId: dispatch.id }
    }

    it('enviar numa sessão e ler em outra com fuso muito diferente: 0 dias, nunca negativo', async () => {
      const s = await supplier()
      const w = await waiting(s)
      const writer = await session('Pacific/Kiritimati') // UTC+14
      const reader = await session('Pacific/Pago_Pago') // UTC-11
      try {
        await writer.send.execute(w.dispatchId)
        const row = (await reader.list.execute({ supplierId: s })).find(
          (r) => r.id === w.occurrenceId
        )
        expect(row?.daysAtSupplier).toBe(0)
      } finally {
        await writer.release()
        await reader.release()
      }
    })

    it('atraso (> 30 dias) é o mesmo em qualquer fuso de leitura', async () => {
      const s = await supplier()
      const early = await waiting(s) // enviada há 29 dias e 23 horas (UTC)
      const late = await waiting(s) // enviada há 30 dias e 1 hora (UTC)
      const sender = await session('UTC')
      await sender.send.execute(early.dispatchId)
      await sender.send.execute(late.dispatchId)
      await sender.release()
      for (const [id, interval] of [
        [early.dispatchId, '29 days 23 hours'],
        [late.dispatchId, '30 days 1 hour']
      ]) {
        await ds.query(
          `UPDATE supplier_dispatch_items SET sent_at = timezone('UTC', now()) - $2::interval WHERE dispatch_id = $1`,
          [id, interval]
        )
      }
      for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) {
        const reader = await session(zone)
        try {
          const row = (await reader.summary.execute()).find(
            (r) => r.supplierId === s
          )
          expect([zone, row?.overdueCount]).toEqual([zone, 1])
        } finally {
          await reader.release()
        }
      }
    })
  })

  describe('criar remessa já com as ocorrências (uma chamada, atômica)', () => {
    it('cria a remessa com os itens de uma vez', async () => {
      const s = await supplier()
      const b = await batch(s)
      const a = await open(await product(b))
      const c = await open(await product(b))
      const detail = await create.execute(
        { supplierId: s, occurrenceIds: [a.id, c.id] },
        user
      )
      expect(detail.itemCount).toBe(2)
      expect(detail.items.map((i) => i.occurrence.id).sort()).toEqual(
        [a.id, c.id].sort()
      )
    })

    it('uma ocorrência inválida desfaz tudo: nenhuma remessa nasce', async () => {
      const s = await supplier()
      const other = await supplier()
      const b = await batch(s)
      const ob = await batch(other)
      const good = await open(await product(b))
      const foreign = await open(await product(ob)) // outro fornecedor: 422
      const before = await count(`SELECT count(*) n FROM supplier_dispatches`)
      await expect(
        create.execute(
          { supplierId: s, occurrenceIds: [good.id, foreign.id] },
          user
        )
      ).rejects.toBeInstanceOf(UnprocessableEntityException)
      expect(await count(`SELECT count(*) n FROM supplier_dispatches`)).toBe(
        before
      )
      expect(
        await count(
          `SELECT count(*) n FROM supplier_dispatch_items WHERE occurrence_id=$1`,
          [good.id]
        )
      ).toBe(0)
    })

    it('sem occurrenceIds segue criando remessa vazia (compatível)', async () => {
      const s = await supplier()
      const detail = await create.execute({ supplierId: s }, user)
      expect(detail.itemCount).toBe(0)
    })
  })
})
