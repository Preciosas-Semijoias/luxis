import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { CustomerPortfolioTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.repository'
import { CustomerPortfolioTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.entity'
import { InventoryTypeOrmRepository } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.repository'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { SaleTypeOrmRepository } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.repository'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** Regravar não pode encher o histórico (Postgres real, PRECIOSAS_PG_TEMP_DB=1). */
const d = pgEnabled ? describe : describe.skip

d('histórico: gravação sem ruído (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const reseller = randomUUID() as UUID

  /** Linhas novas do histórico geradas por `action`, como "tabela:OPERAÇÃO". */
  const changes = async (action: () => Promise<unknown>) => {
    const [{ mark }] = await ds.query('SELECT clock_timestamp()::text AS mark')
    await action()
    const rows = await ds.query(
      `SELECT entity || ':' || CASE WHEN "before" IS NULL THEN 'INSERT'
                WHEN "after" IS NULL THEN 'DELETE' ELSE 'UPDATE' END AS c
         FROM audit_log WHERE occurred_at > $1::timestamptz ORDER BY c`,
      [mark]
    )
    return rows.map((r: { c: string }) => r.c)
  }
  const piece = async () => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1,$2,$3,$4,10,30,'ASSIGNED')`,
      [id, `SN-${id.slice(0, 13)}`, randomUUID(), randomUUID()]
    )
    return id
  }
  const customer = async () => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'C','11912345678')`,
      [id]
    )
    return id
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1,'R','X','11912345678',$2,'x','RESELLER','Rua','ACTIVE',false)`,
      [reseller, `${reseller}@teste.local`]
    )
  })
  afterAll(async () => {
    await drop?.()
  })

  it('estoque: regravar igual não gera linha; tirar uma peça gera só a dela', async () => {
    const repo = new InventoryTypeOrmRepository(
      ds.getRepository(InventoryTypeOrmEntity),
      ds
    )
    await ds.query(`INSERT INTO inventories (reseller_id) VALUES ($1)`, [
      reseller
    ])
    const ids = [await piece(), await piece(), await piece()]
    const inventory = (await repo.findByResellerId(reseller))!
    for (const id of ids) inventory.addProduct(id)
    await repo.save(inventory)

    expect(await changes(() => repo.save(inventory))).toEqual([])
    inventory.removeProduct(ids[1])
    expect(await changes(() => repo.save(inventory))).toEqual([
      // a lista de ids na linha do estoque muda junto
      'inventories:UPDATE',
      'inventory_products:DELETE'
    ])
    expect((await repo.findByResellerId(reseller))!.products.sort()).toEqual(
      [ids[0], ids[2]].sort()
    )
  })

  it('carteira: regravar igual não gera linha; uma cliente nova gera só as dela', async () => {
    const repo = new CustomerPortfolioTypeOrmRepository(
      ds.getRepository(CustomerPortfolioTypeOrmEntity),
      ds
    )
    const portfolioId = randomUUID()
    const first = await customer()
    const second = await customer()
    await ds.query(
      `INSERT INTO customer_portfolios (id, "resellerId", "customerIds") VALUES ($1,$2,'{}')`,
      [portfolioId, reseller]
    )
    const portfolio = (await repo.findByResellerId(reseller))!
    portfolio.addCustomer(first)
    await repo.save(portfolio)

    expect(await changes(() => repo.save(portfolio))).toEqual([])
    portfolio.addCustomer(second)
    const added = await changes(() => repo.save(portfolio))
    expect(added).toEqual([
      'customer_portfolio_customers:INSERT',
      'customer_portfolios:UPDATE'
    ])
  })

  it('venda: regravar igual não gera linha; mudar um preço gera só a linha dele', async () => {
    const repo = new SaleTypeOrmRepository(
      ds.getRepository(SaleTypeOrmEntity),
      ds
    )
    const saleId = randomUUID() as UUID
    const ids = [await piece(), await piece()]
    await ds.query(
      `INSERT INTO sales (id, customer_id, reseller_id, product_ids, sale_date, total_amount,
                          payment_method, number_installments, installments_interval, status, installments_paid)
       VALUES ($1,$2,$3,$4,'2026-12-01',60,'PIX',1,0,'CONFIRMED',0)`,
      [saleId, await customer(), reseller, ids]
    )
    for (const [position, id] of ids.entries()) {
      await ds.query(
        `INSERT INTO sale_products (sale_id, product_id, position, applied_price) VALUES ($1,$2,$3,30)`,
        [saleId, id, position]
      )
    }
    // a primeira gravação pode normalizar a linha da venda
    await repo.updateLocked(saleId, (sale) => sale)

    expect(
      await changes(() => repo.updateLocked(saleId, (sale) => sale))
    ).toEqual([])
    expect(
      await changes(() =>
        repo.updateLocked(saleId, (sale) => {
          sale.appliedPrices.set(ids[0], '25.00')
          return sale
        })
      )
    ).toEqual(['sale_products:UPDATE'])
  })

  it('modelo: regravar igual não gera linha; trocar uma foto gera só a dela', async () => {
    const repo = new ProductModelTypeOrmRepository(
      ds.getRepository(ProductModelTypeOrmEntity)
    )
    const categoryId = randomUUID()
    const modelId = randomUUID() as UUID
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Colares','ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1,'Colar',$2,100,'https://m/a.jpg','colar')`,
      [modelId, categoryId]
    )
    for (const [position, url] of ['a', 'b'].entries()) {
      await ds.query(
        `INSERT INTO product_model_images (product_model_id, url, position) VALUES ($1,$2,$3)`,
        [modelId, `https://m/${url}.jpg`, position]
      )
    }
    const model = (await repo.findById(modelId))!
    await repo.update(model)

    expect(await changes(() => repo.update(model))).toEqual([])
    model.images[1] = { ...model.images[1], url: 'https://m/c.jpg' }
    expect(await changes(() => repo.update(model))).toEqual([
      'product_model_images:DELETE',
      'product_model_images:INSERT'
    ])
  })
})
