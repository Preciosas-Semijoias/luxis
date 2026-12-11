import { randomUUID } from 'crypto'
import { OrderTypeOrmEntity } from '@/shared/infra/persistence/typeorm/order/order.typeorm.entity'
import { OrderItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/order/order-item.typeorm.entity'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CampaignTypeOrmEntity } from '@/shared/infra/persistence/typeorm/campaign/campaign.typeorm.entity'
import { PromotionTypeOrmEntity } from '@/shared/infra/persistence/typeorm/promotion/promotion.typeorm.entity'
import { PromotionTargetTypeOrmEntity } from '@/shared/infra/persistence/typeorm/promotion/promotion-target.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { DataSource } from 'typeorm'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerPortfolio } from '@/modules/customer-portfolio/domain/entities/customer-portfolio.entity'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { CustomerPortfolioCustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio-customer.typeorm.entity'
import { CustomerPortfolioTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.entity'
import { CustomerPortfolioTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.repository'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { SaleProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale-product.typeorm.entity'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SaleTypeOrmRepository } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.repository'

/**
 * Cliente em duas carteiras (N:N) contra um Postgres REAL já migrado: a página
 * (admin e por revendedora), a busca e os KPIs de clientes não podem duplicar
 * nem vazar. Ative com:
 *   PRECIOSAS_PG_TEST_DB=preciosas_t27 [DB_HOST/DB_PORT/DB_USER/DB_PASSWORD] npm --prefix backend test -- portfolio-shared-customer
 * Sem a variável, a suíte é ignorada (CI sem Postgres).
 */
const dbName = process.env.PRECIOSAS_PG_TEST_DB
const d = dbName ? describe : describe.skip

d('carteira N:N: cliente compartilhada (Postgres real)', () => {
  let ds: DataSource
  let customers: CustomerTypeOrmRepository
  let portfolios: CustomerPortfolioTypeOrmRepository
  let sales: SaleTypeOrmRepository

  const reseller = () => randomUUID()
  const novaCliente = (nome: string) =>
    new Customer(randomUUID(), new Name(nome), new PhoneNumber('11987654321'))

  const hoje = () => new Date().toISOString().slice(0, 10)
  const venda = (resellerId: string, customerId: string) =>
    ds.query(
      `INSERT INTO sales (id, customer_id, reseller_id, product_ids, sale_date, total_amount,
                          payment_method, number_installments, installments_interval, status)
       VALUES ($1, $2, $3, '{}', $4, 100, 'PIX', 1, 30, 'CONFIRMED')`,
      [randomUUID(), customerId, resellerId, hoje()]
    )

  beforeAll(async () => {
    ds = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5434),
      username: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? 'postgres',
      database: dbName,
      entities: [
        CampaignTypeOrmEntity,
        CustomerTypeOrmEntity,
        CustomerPortfolioTypeOrmEntity,
        CustomerPortfolioCustomerTypeOrmEntity,
        SaleTypeOrmEntity,
        SaleProductTypeOrmEntity,
        OrderTypeOrmEntity,
        UserTypeOrmEntity,
        ProductModelTypeOrmEntity,
        ProductModelImageTypeOrmEntity,
        ProductModelMergeTypeOrmEntity,
        OrderItemTypeOrmEntity,
        PromotionTypeOrmEntity,
        PromotionTargetTypeOrmEntity,
        CategoryTypeOrmEntity,
        ProductTypeOrmEntity
      ],
      synchronize: false
    })
    await ds.initialize()
    customers = new CustomerTypeOrmRepository(
      ds.getRepository(CustomerTypeOrmEntity)
    )
    portfolios = new CustomerPortfolioTypeOrmRepository(
      ds.getRepository(CustomerPortfolioTypeOrmEntity),
      ds
    )
    sales = new SaleTypeOrmRepository(ds.getRepository(SaleTypeOrmEntity), ds)
  })

  afterAll(async () => {
    await ds?.destroy()
  })

  it('a mesma cliente em duas carteiras: página de cada uma vê só as suas e o admin conta uma vez', async () => {
    const a = reseller()
    const b = reseller()
    const comum = await customers.create(novaCliente('Carla Compartilhada'))
    const soA = await customers.create(novaCliente('Ana Exclusiva'))
    const soB = await customers.create(novaCliente('Beatriz Exclusiva'))
    await portfolios.save(
      new CustomerPortfolio(
        randomUUID(),
        a as never,
        new Set([comum.id, soA.id])
      )
    )
    await portfolios.save(
      new CustomerPortfolio(
        randomUUID(),
        b as never,
        new Set([comum.id, soB.id])
      )
    )

    const idsDe = async (resellerId: string, search?: string) => {
      const carteira = await portfolios.findByResellerId(resellerId as never)
      const page = await customers.findPage(
        { search },
        carteira?.customers,
        resellerId as never
      )
      return page.items.map((c) => c.id)
    }

    expect((await idsDe(a)).sort()).toEqual([comum.id, soA.id].sort())
    expect((await idsDe(b)).sort()).toEqual([comum.id, soB.id].sort())
    // busca e filtro nunca furam o escopo da carteira
    expect(await idsDe(a, 'Beatriz')).toEqual([])
    expect(await idsDe(b, 'Ana')).toEqual([])
    expect(await idsDe(a, 'Compartilhada')).toEqual([comum.id])

    // quantas carteiras mantêm cada cliente
    expect(await portfolios.countByCustomerId(comum.id)).toBe(2)
    expect(await portfolios.countByCustomerId(soA.id)).toBe(1)

    // admin (sem escopo) enxerga cada cliente uma única vez
    const todas = await customers.findPage({ search: 'Carla Compartilhada' })
    expect(todas.items.filter((c) => c.id === comum.id)).toHaveLength(1)
  })

  it('KPIs de clientes: compradora compartilhada conta uma vez no total e uma vez por revendedora', async () => {
    const a = reseller()
    const b = reseller()
    const comum = await customers.create(novaCliente('Dora Compradora'))
    // base compartilhada com outros testes: compara contra o próprio "antes"
    const antes = await sales.customerFacts()
    await venda(a, comum.id)
    await venda(b, comum.id)

    const global = await sales.customerFacts()
    const daA = await sales.customerFacts(a as never)
    const daB = await sales.customerFacts(b as never)

    // por revendedora: só as vendas dela (a cliente conta 1, com 1 compra)
    expect(daA.buyersThisMonth).toBe(1)
    expect(daB.buyersThisMonth).toBe(1)
    expect(daA.newThisMonth).toBe(1)
    expect(daA.recurring).toBe(0)

    // no total do admin a mesma cliente é UMA pessoa (não 2), embora tenha
    // comprado de duas revendedoras
    expect(global.buyersThisMonth).toBe(antes.buyersThisMonth + 1)
    expect(global.newThisMonth).toBe(antes.newThisMonth + 1)
    expect(global.recurring).toBe(antes.recurring + 1)
  })
})
