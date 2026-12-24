import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { SalePriceCalculatorService } from '@/modules/sale/application/services/sale-price-calculator.service'
import { ConfirmSaleUseCase } from '@/modules/sale/application/use-cases/confirm-sale.use-case'
import { DeleteSaleUseCase } from '@/modules/sale/application/use-cases/delete-sale.use-case'
import { MarkInstallmentPaidUseCase } from '@/modules/sale/application/use-cases/mark-installment-paid.use-case'
import { UpdateSaleStatusUseCase } from '@/modules/sale/application/use-cases/update-sale-status.use-case'
import { UpdateSaleAdminStrategy } from '@/modules/sale/application/use-cases/update/strategies/update-sale-admin.strategy'
import { UpdateSaleResellerStrategy } from '@/modules/sale/application/use-cases/update/strategies/update-sale-reseller.strategy'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SaleTypeOrmRepository } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Corridas em vendas, contra um Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 sale-concurrency
 *
 * O teste segura a trava das peças: o confirm/cancelamento trava a venda e
 * para ali; a segunda operação chega com a primeira ainda sem commit.
 */
const d = pgEnabled ? describe : describe.skip

d('corridas em vendas (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: SaleTypeOrmRepository
  const resellerId = randomUUID() as UUID
  const reseller = { id: resellerId, role: Role.RESELLER } as UserPayload
  const admin = { id: randomUUID(), role: Role.ADMIN } as UserPayload
  const customerId = randomUUID() as UUID
  const batchId = randomUUID() as UUID
  const modelId = randomUUID() as UUID

  const piece = async (
    price: string,
    status: 'ASSIGNED' | 'SOLD' = 'ASSIGNED'
  ): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, $5, $6, '2020-01-01')`,
      [id, `0126A-AA-AAA-${id.slice(0, 6)}`, modelId, batchId, price, status]
    )
    if (status === 'ASSIGNED') {
      await ds.query(
        `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
        [resellerId, id]
      )
    }
    return id
  }

  const createSale = async (
    productIds: UUID[],
    total: string,
    status = SaleStatus.PENDING,
    installments = 1
  ): Promise<UUID> => {
    const sale = new Sale(
      randomUUID() as UUID,
      customerId,
      resellerId,
      productIds,
      new Date('2026-12-10'),
      new Currency(total),
      PaymentMethod.PIX,
      new Unit(installments),
      status,
      new Unit(installments > 1 ? 30 : 0),
      new Unit(0)
    )
    await repo.create(sale)
    return sale.id
  }

  const lockWaiters = async (): Promise<number> =>
    (
      await ds.query(
        `SELECT COUNT(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`
      )
    )[0].n

  const until = async (waiters: number) => {
    for (let i = 0; i < 500; i++) {
      if ((await lockWaiters()) >= waiters) return
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    throw new Error(`não houve ${waiters} transações esperando trava`)
  }

  /** `first` trava a venda e para nas peças; `second` chega antes do commit. */
  const race = async (
    productIds: UUID[],
    first: () => Promise<unknown>,
    second: () => Promise<unknown>
  ) => {
    const blocker = ds.createQueryRunner()
    await blocker.startTransaction()
    await blocker.query(
      `SELECT id FROM products WHERE id = ANY($1) FOR UPDATE`,
      [productIds]
    )
    let results: Promise<PromiseSettledResult<unknown>[]>
    try {
      const a = first()
      a.catch(() => undefined)
      await until(1)
      const b = second()
      results = Promise.allSettled([a, b])
      await until(2)
    } finally {
      await blocker.commitTransaction()
      await blocker.release()
    }
    return await results
  }

  const saleRow = async (id: UUID) =>
    await ds.getRepository(SaleTypeOrmEntity).findOne({ where: { id } })

  const lines = async (id: UUID): Promise<string[]> =>
    (
      await ds.query(
        `SELECT product_id FROM sale_products WHERE sale_id = $1 ORDER BY position`,
        [id]
      )
    ).map((row: { product_id: string }) => row.product_id)

  const confirm = (id: UUID) => () =>
    new ConfirmSaleUseCase(ds).execute(id, reseller)

  const calculator = () =>
    new SalePriceCalculatorService({
      findManyByIds: async (ids: UUID[]) =>
        (
          await ds.query(
            `SELECT id, sale_price FROM products WHERE id = ANY($1)`,
            [ids]
          )
        ).map((row: { id: string; sale_price: string }) => ({
          id: row.id,
          salePrice: new Currency(row.sale_price)
        }))
    } as never)

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([SaleTypeOrmEntity]))
    const categoryId = randomUUID()
    const supplierId = randomUUID()
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'F', '11999999999')`,
      [supplierId]
    )
    await ds.query(
      `INSERT INTO batches (id, arrival_date, supplier_id) VALUES ($1, '2020-01-01', $2)`,
      [batchId, supplierId]
    )
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status)
       VALUES ($1, 'Rev', 'X', '11912345678', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE')`,
      [resellerId, `${resellerId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO inventories (reseller_id, product_ids) VALUES ($1, '{}')`,
      [resellerId]
    )
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente', '11987654321')`,
      [customerId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Modelo', $2, 10, 'x', 'modelo')`,
      [modelId, categoryId]
    )
    repo = new SaleTypeOrmRepository(ds.getRepository(SaleTypeOrmEntity), ds)
  }, 60_000)
  afterAll(async () => drop?.())

  it('excluir durante a confirmação não apaga a venda confirmada', async () => {
    const a = await piece('100.00')
    const id = await createSale([a], '100.00')

    const [confirmed, deleted] = await race([a], confirm(id), () =>
      new DeleteSaleUseCase(repo).execute(id, reseller)
    )

    expect(confirmed.status).toBe('fulfilled')
    expect(deleted.status).toBe('rejected')
    expect((await saleRow(id))?.status).toBe(SaleStatus.INSTALLMENTS_PAID)
    expect(await lines(id)).toEqual([a])
  })

  it.each([
    ['revendedora', reseller],
    ['admin', admin]
  ])(
    'editar (%s) durante a confirmação não troca as peças da venda confirmada',
    async (_n, user) => {
      const expensive = await piece('100.00')
      const cheap = await piece('10.00')
      const id = await createSale([expensive], '100.00')
      const verifier = { verifyOwnership: async () => undefined }
      const strategy =
        user.role === Role.ADMIN
          ? new UpdateSaleAdminStrategy(
              {} as never,
              repo,
              calculator(),
              { findById: async () => ({ role: Role.RESELLER }) } as never,
              verifier
            )
          : new UpdateSaleResellerStrategy(repo, calculator(), verifier)

      const [confirmed, edited] = await race([expensive], confirm(id), () =>
        strategy.execute(id, { productIds: [cheap] } as never, user)
      )

      expect(confirmed.status).toBe('fulfilled')
      expect(edited.status).toBe('rejected')
      const row = await saleRow(id)
      expect(row?.status).toBe(SaleStatus.INSTALLMENTS_PAID)
      expect(row?.totalAmount).toBe('100.00')
      expect(await lines(id)).toEqual([expensive])
    }
  )

  it('pagar parcela durante o cancelamento não reativa a venda', async () => {
    const a = await piece('100.00', 'SOLD')
    const id = await createSale(
      [a],
      '100.00',
      SaleStatus.INSTALLMENTS_PENDING,
      2
    )

    const [cancelled, paid] = await race(
      [a],
      () =>
        new UpdateSaleStatusUseCase(ds).execute(
          id,
          { status: SaleStatus.CANCELLED },
          reseller
        ),
      () =>
        new MarkInstallmentPaidUseCase(repo).execute(
          id,
          { installmentNumber: 1 },
          reseller
        )
    )

    expect(cancelled.status).toBe('fulfilled')
    expect(paid.status).toBe('rejected')
    const row = await saleRow(id)
    expect(row?.status).toBe(SaleStatus.CANCELLED)
    expect(row?.installmentsPaid).toBe(0)
  })
})
