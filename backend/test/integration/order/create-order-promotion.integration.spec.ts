import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { CartRuleTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule.typeorm.repository'
import { CreateOrderUseCase } from '@/modules/order/application/use-cases/create-order.use-case'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PromotionTypeOrmRepository } from '@/modules/promotion/infra/promotion.typeorm.repository'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { ResellerCatalogTypeOrmRepository } from '@/modules/reseller-catalog/infra/reseller-catalog.typeorm.repository'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Reenvio do mesmo carrinho com promoção limitada, contra um Postgres REAL:
 * a reserva do pedido da própria cliente não conta contra o reenvio.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 create-order-promotion
 */
const d = pgEnabled ? describe : describe.skip

d('checkout com promoção limitada: idempotência (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let useCase: CreateOrderUseCase
  const adminId = randomUUID() as UUID
  const categoryId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const BASE = '120.00'
  const PROMO = '80.00'
  const slug = 'modelo-promo'
  let targetId: UUID
  const resellerId = randomUUID() as UUID
  const CODE = 'abcdefghjkmn'
  // outra revendedora, com a mesma peça no estoque
  const resellerB = randomUUID() as UUID
  const CODE_B = 'nmkjhgfedcba'

  const customers = new Map<string, { id: string; sub: string }>()
  const novaCliente = async () => {
    const id = randomUUID()
    const sub = `sub-${id}`
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente', '11987654321')`,
      [id]
    )
    customers.set(sub, { id, sub })
    return { id, principal: { sub } as CustomerPrincipal }
  }
  const resetTarget = async (limit: number) => {
    await ds.query(`DELETE FROM order_items`)
    await ds.query(`DELETE FROM orders`)
    await ds.query(
      `UPDATE promotion_targets SET unit_limit = $2, units_consumed = 0 WHERE id = $1`,
      [targetId, limit]
    )
  }
  const items = async (code: string) =>
    ds.query(
      `SELECT oi.quantity, oi.unit_price, oi.promotion_target_id
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.code = $1 ORDER BY oi.unit_price`,
      [code]
    )
  const orderCount = async (customerId: string, status?: string) =>
    Number(
      (
        await ds.query(
          `SELECT COUNT(*)::int AS n FROM orders WHERE customer_id = $1 ${
            status ? `AND status = '${status}'` : ''
          }`,
          [customerId]
        )
      )[0].n
    )

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE')`,
      [adminId, `${adminId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Modelo', $2, 120, 'x', $3)`,
      [modelId, categoryId, slug]
    )
    const promoId = randomUUID()
    targetId = randomUUID() as UUID
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES ($1, 'Promo', 'FIXED_PRICE', '2020-01-01', '2099-01-01', $2)`,
      [promoId, adminId]
    )
    await ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, product_model_id, value, unit_limit)
       VALUES ($1, $2, $3, $4, 1)`,
      [targetId, promoId, modelId, PROMO]
    )
    for (const [owner, ownerCode] of [
      [resellerId, CODE],
      [resellerB, CODE_B]
    ]) {
      await ds.query(
        `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, catalog_code)
         VALUES ($1, 'Ana', 'X', '11933334444', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE', $3)`,
        [owner, `${owner}@teste.local`, ownerCode]
      )
      const productId = randomUUID()
      await ds.query(
        `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
         VALUES ($1, $2, $3, $4, 5, 10, 'ASSIGNED')`,
        [productId, `SN-${productId}`, modelId, randomUUID()]
      )
      await ds.query(`INSERT INTO inventories (reseller_id) VALUES ($1)`, [
        owner
      ])
      await ds.query(
        `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
        [owner, productId]
      )
    }
    const orders = new OrderTypeOrmRepository(ds)
    const catalog = {
      findVisibleByModelIds: async () => [
        { modelId, categoryId, suggestedPrice: BASE }
      ]
    } as never
    const pricing = new PricingService(
      catalog,
      new PromotionTypeOrmRepository(ds),
      new CartRuleTypeOrmRepository(ds)
    )
    useCase = new CreateOrderUseCase(
      {
        findByCognitoSub: async (sub: string) => ({
          id: customers.get(sub)?.id,
          status: CustomerStatus.ACTIVE,
          lat: undefined,
          lng: undefined
        })
      } as never,
      {
        get: async () => ({
          radiusKm: 30,
          tieBandKm: 1,
          adminWhatsapp: '5511999999999'
        })
      } as never,
      orders,
      pricing,
      new ResellerCatalogTypeOrmRepository(ds)
    )
  })
  afterAll(async () => drop?.())

  it('o mesmo carrinho duas vezes (restam == quantidade): UM pedido, preço promocional mantido', async () => {
    await resetTarget(3)
    const c = await novaCliente()
    const cart = [{ slug, quantity: 3 }]
    const first = await useCase.execute(c.principal, cart)
    const again = await useCase.execute(c.principal, cart)
    expect(again.code).toBe(first.code)
    expect(await orderCount(c.id)).toBe(1)
    expect(await items(first.code)).toEqual([
      expect.objectContaining({
        quantity: 3,
        unit_price: PROMO,
        promotion_target_id: targetId
      })
    ])
  })

  it('reenvio com excedente (restam 5, pede 7): um pedido só, 5 promocionais + 2 normais', async () => {
    await resetTarget(5)
    const c = await novaCliente()
    const cart = [{ slug, quantity: 7 }]
    const first = await useCase.execute(c.principal, cart)
    const again = await useCase.execute(c.principal, cart)
    expect(again.code).toBe(first.code)
    expect(await orderCount(c.id)).toBe(1)
    expect(await items(first.code)).toEqual([
      expect.objectContaining({ quantity: 5, unit_price: PROMO }),
      expect.objectContaining({ quantity: 2, unit_price: BASE })
    ])
  })

  it('reenvio depois de a revendedora abrir o WhatsApp também reaproveita', async () => {
    await resetTarget(3)
    const c = await novaCliente()
    const cart = [{ slug, quantity: 3 }]
    const first = await useCase.execute(c.principal, cart)
    await ds.query(`UPDATE orders SET wa_opened_at = now() WHERE code = $1`, [
      first.code
    ])
    const again = await useCase.execute(c.principal, cart)
    expect(again.code).toBe(first.code)
    expect(await orderCount(c.id)).toBe(1)
  })

  it('carrinho diferente cria pedido novo, expira o antigo e pega a promoção que sobrou', async () => {
    await resetTarget(3)
    const c = await novaCliente()
    const first = await useCase.execute(c.principal, [{ slug, quantity: 3 }])
    const other = await useCase.execute(c.principal, [{ slug, quantity: 2 }])
    expect(other.code).not.toBe(first.code)
    expect(await orderCount(c.id, 'EXPIRED')).toBe(1)
    // a reserva do pedido expirado não pesou: as 2 unidades saem promocionais
    expect(await items(other.code)).toEqual([
      expect.objectContaining({ quantity: 2, unit_price: PROMO })
    ])
  })

  it('a reserva de OUTRA cliente continua contando: o excedente sai a preço base', async () => {
    await resetTarget(3)
    const a = await novaCliente()
    const b = await novaCliente()
    await useCase.execute(a.principal, [{ slug, quantity: 3 }])
    const second = await useCase.execute(b.principal, [{ slug, quantity: 2 }])
    expect(await items(second.code)).toEqual([
      expect.objectContaining({ quantity: 2, unit_price: BASE })
    ])
  })

  it('promoção com limite: a reserva do pedido aberto no geral conta na cotação do link', async () => {
    await resetTarget(3)
    const c = await novaCliente()
    const cart = [{ slug, quantity: 3 }]
    await useCase.execute(c.principal, cart)
    const viaLink = await useCase.execute(c.principal, cart, null, CODE)
    expect(await items(viaLink.code)).toEqual([
      expect.objectContaining({ quantity: 3, unit_price: BASE })
    ])
    expect(await orderCount(c.id)).toBe(2)
    expect(await orderCount(c.id, 'EXPIRED')).toBe(0)
  })

  it('e a do link conta na cotação do geral; o reenvio no link não compete consigo mesmo', async () => {
    await resetTarget(3)
    const c = await novaCliente()
    const cart = [{ slug, quantity: 3 }]
    const first = await useCase.execute(c.principal, cart, null, CODE)
    const again = await useCase.execute(c.principal, cart, null, CODE)
    expect(again.code).toBe(first.code)
    expect(await items(first.code)).toEqual([
      expect.objectContaining({ quantity: 3, unit_price: PROMO })
    ])
    const general = await useCase.execute(c.principal, cart)
    expect(await items(general.code)).toEqual([
      expect.objectContaining({ quantity: 3, unit_price: BASE })
    ])
  })

  it('a reserva do link de uma revendedora conta no link da outra', async () => {
    await resetTarget(3)
    const c = await novaCliente()
    const cart = [{ slug, quantity: 3 }]
    const first = await useCase.execute(c.principal, cart, null, CODE)
    const second = await useCase.execute(c.principal, cart, null, CODE_B)
    expect(second.code).not.toBe(first.code)
    expect(await items(second.code)).toEqual([
      expect.objectContaining({ quantity: 3, unit_price: BASE })
    ])
    // compras paralelas: nenhum pedido expira o outro
    expect(await orderCount(c.id, 'EXPIRED')).toBe(0)

    // e o reenvio em B não compete consigo, só com o pedido de A
    const again = await useCase.execute(c.principal, cart, null, CODE_B)
    expect(again.code).toBe(second.code)
  })
})
