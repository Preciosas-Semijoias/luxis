import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { CartRuleTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule.typeorm.repository'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import {
  CouponNotAppliedException,
  CreateOrderUseCase
} from '@/modules/order/application/use-cases/create-order.use-case'
import { GetOrderUseCase } from '@/modules/order/application/use-cases/get-order.use-case'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PromotionTypeOrmRepository } from '@/modules/promotion/infra/promotion.typeorm.repository'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Checkout com cupom e regras de carrinho contra Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 create-order-coupon
 */
const d = pgEnabled ? describe : describe.skip

d(
  'checkout com cupom: desconto por item e regras aplicadas (Postgres real)',
  () => {
    let ds: DataSource
    let drop: () => Promise<void>
    let useCase: CreateOrderUseCase
    let pricing: PricingService
    let orders: OrderTypeOrmRepository
    const adminId = randomUUID() as UUID
    const categoryId = randomUUID() as UUID
    const modelA = randomUUID() as UUID
    const modelB = randomUUID() as UUID
    const PRICES: Record<string, string> = {
      [modelA]: '100.00',
      [modelB]: '50.00'
    }
    const customers = new Map<string, string>()

    const novaCliente = async () => {
      const id = randomUUID()
      const sub = `sub-${id}`
      await ds.query(
        `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente', '11987654321')`,
        [id]
      )
      customers.set(sub, id)
      return { id, principal: { sub } as CustomerPrincipal }
    }
    const novaRegra = async (over: {
      name: string
      code?: string | null
      percent?: string
      amount?: string
      maxUses?: number | null
    }) => {
      const id = randomUUID() as UUID
      await ds.query(
        `INSERT INTO cart_rules (id, name, kind, code, starts_at, ends_at, max_uses, params, created_by, scope)
       VALUES ($1,$2,'ORDER_DISCOUNT',$3,'2020-01-01','2099-01-01',$4,$5,$6,'{"all": true, "models": [], "categories": []}')`,
        [
          id,
          over.name,
          over.code ?? null,
          over.maxUses ?? null,
          JSON.stringify(
            over.amount
              ? { discountKind: 'AMOUNT', value: over.amount }
              : { discountKind: 'PERCENT', value: over.percent ?? '10' }
          ),
          adminId
        ]
      )
      return id
    }
    const limpar = async () => {
      await ds.query(`DELETE FROM order_applied_rules`)
      await ds.query(`DELETE FROM order_items`)
      await ds.query(`DELETE FROM orders`)
      await ds.query(`DELETE FROM cart_rules`)
    }
    const itens = async (code: string) =>
      ds.query(
        `SELECT oi.product_model_id, oi.quantity, oi.unit_price::text AS unit_price,
              oi.discount::text AS discount
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.code = $1 ORDER BY oi.unit_price DESC`,
        [code]
      )
    const regras = async (code: string) =>
      ds.query(
        `SELECT oar.rule_id, oar.code, oar.name, oar.total_discount::text AS total_discount
         FROM order_applied_rules oar JOIN orders o ON o.id = oar.order_id
        WHERE o.code = $1 ORDER BY oar.name`,
        [code]
      )
    const pedidos = async (customerId: string, status?: string) =>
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

    const CART = [
      { slug: 'modelo-a', quantity: 2 },
      { slug: 'modelo-b', quantity: 1 }
    ]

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
      for (const [id, slug, price] of [
        [modelA, 'modelo-a', '100'],
        [modelB, 'modelo-b', '50']
      ]) {
        await ds.query(
          `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
         VALUES ($1, $2, $3, $4, 'x', $5)`,
          [id, slug, categoryId, price, slug]
        )
      }
      orders = new OrderTypeOrmRepository(ds)
      const catalog = {
        findVisibleByModelIds: async (ids: string[]) =>
          ids
            .filter((id) => PRICES[id])
            .map((id) => ({
              modelId: id,
              categoryId,
              suggestedPrice: PRICES[id]
            }))
      } as never
      pricing = new PricingService(
        catalog,
        new PromotionTypeOrmRepository(ds),
        new CartRuleTypeOrmRepository(ds)
      )
      useCase = new CreateOrderUseCase(
        {
          findByCognitoSub: async (sub: string) => ({
            id: customers.get(sub),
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
        {} as never
      )
    })
    afterAll(async () => drop?.())
    beforeEach(limpar)

    it('grava o desconto por item e a regra aplicada, e a soma bate com a cotação', async () => {
      const ruleId = await novaRegra({
        name: 'XPTO 10%',
        code: 'XPTO',
        percent: '10'
      })
      const c = await novaCliente()
      const res = await useCase.execute(c.principal, CART, 'xpto')
      const quote = await pricing.quoteCart({
        lines: [
          { productModelId: modelA, quantity: 2 },
          { productModelId: modelB, quantity: 1 }
        ],
        couponCode: 'XPTO',
        customerId: c.id as UUID
      })
      expect(quote.total).toBe('225.00')
      const rows = await itens(res.code)
      // unit_price continua o de antes das regras; 10% de 250,00 = 25,00 rateado por linha
      expect(rows).toEqual([
        expect.objectContaining({
          unit_price: '100.00',
          quantity: 2,
          discount: '20.00'
        }),
        expect.objectContaining({
          unit_price: '50.00',
          quantity: 1,
          discount: '5.00'
        })
      ])
      const soma = rows.reduce(
        (
          s: number,
          r: { unit_price: string; quantity: number; discount: string }
        ) => s + Number(r.unit_price) * r.quantity - Number(r.discount),
        0
      )
      expect(soma.toFixed(2)).toBe(quote.total)
      expect(await regras(res.code)).toEqual([
        {
          rule_id: ruleId,
          code: 'XPTO',
          name: 'XPTO 10%',
          total_discount: '25.00'
        }
      ])
    })

    it('o detalhe do pedido expõe discount por item e appliedRules, com o total já descontado', async () => {
      await novaRegra({ name: 'XPTO 10%', code: 'XPTO' })
      const c = await novaCliente()
      const res = await useCase.execute(c.principal, CART, 'XPTO')
      const [{ id }] = await ds.query(`SELECT id FROM orders WHERE code = $1`, [
        res.code
      ])
      const get = new GetOrderUseCase(orders, {
        get: async () => ({ radiusKm: 30 })
      } as never)
      const dto = await get.execute(
        { role: Role.ADMIN, id: adminId } as never,
        id
      )
      expect(dto.total).toBe('225.00')
      expect(dto.items.map((i) => i.discount).sort()).toEqual(['20.00', '5.00'])
      expect(dto.appliedRules).toEqual([
        { code: 'XPTO', name: 'XPTO 10%', discount: '25.00' }
      ])
    })

    it('regra automática sem cupom também grava desconto e regra (código nulo)', async () => {
      await novaRegra({ name: 'R$ 30 off', amount: '30' })
      const c = await novaCliente()
      const res = await useCase.execute(c.principal, CART)
      const rows = await itens(res.code)
      expect(rows.map((r: { discount: string }) => r.discount)).toEqual([
        '24.00',
        '6.00'
      ])
      const [r] = await regras(res.code)
      expect(r).toEqual(
        expect.objectContaining({
          code: null,
          name: 'R$ 30 off',
          total_discount: '30.00'
        })
      )
    })

    it('pedido sem regra: discount 0.00 e nenhuma regra gravada', async () => {
      const c = await novaCliente()
      const res = await useCase.execute(c.principal, CART)
      expect(
        (await itens(res.code)).map((r: { discount: string }) => r.discount)
      ).toEqual(['0.00', '0.00'])
      expect(await regras(res.code)).toEqual([])
    })

    it('cupom inválido: 409 com o hint e NENHUM pedido criado', async () => {
      await novaRegra({ name: 'Esgotado', code: 'ESGOTA', maxUses: 1 })
      await ds.query(
        `UPDATE cart_rules SET uses_consumed = 1 WHERE code = 'ESGOTA'`
      )
      const c = await novaCliente()
      const unknown = await useCase
        .execute(c.principal, CART, 'nada')
        .catch((e) => e)
      expect(unknown).toBeInstanceOf(CouponNotAppliedException)
      expect(unknown.getResponse().hint.kind).toBe('COUPON_UNKNOWN')
      const exhausted = await useCase
        .execute(c.principal, CART, 'esgota')
        .catch((e) => e)
      expect(exhausted).toBeInstanceOf(CouponNotAppliedException)
      expect(exhausted.getResponse().hint.kind).toBe('COUPON_EXHAUSTED')
      expect(await pedidos(c.id)).toBe(0)
    })

    it('reenvio idêntico (mesmos itens e cupom) reaproveita o pedido, mesmo com o pedido aberto da cliente', async () => {
      await novaRegra({ name: 'XPTO 10%', code: 'XPTO', maxUses: 1 })
      const c = await novaCliente()
      const first = await useCase.execute(c.principal, CART, 'xpto')
      const again = await useCase.execute(c.principal, CART, ' XPTO ')
      expect(again.code).toBe(first.code)
      expect(await pedidos(c.id)).toBe(1)
      expect(await regras(first.code)).toHaveLength(1)
    })

    it('cupom diferente (ou sem cupom) cria pedido novo e expira o antigo ainda sem WhatsApp', async () => {
      await novaRegra({ name: 'XPTO 10%', code: 'XPTO', percent: '10' })
      await novaRegra({ name: 'OUTRO 20%', code: 'OUTRO', percent: '20' })
      const c = await novaCliente()
      const first = await useCase.execute(c.principal, CART, 'xpto')
      const other = await useCase.execute(c.principal, CART, 'outro')
      expect(other.code).not.toBe(first.code)
      expect(await pedidos(c.id, 'EXPIRED')).toBe(1)
      expect((await regras(other.code))[0].total_discount).toBe('50.00')
      const none = await useCase.execute(c.principal, CART)
      expect(none.code).not.toBe(other.code)
      expect(await regras(none.code)).toEqual([])
      expect(await pedidos(c.id)).toBe(3)
    })

    it('carrinho diferente com o mesmo cupom cria pedido novo', async () => {
      await novaRegra({ name: 'XPTO 10%', code: 'XPTO' })
      const c = await novaCliente()
      const first = await useCase.execute(c.principal, CART, 'xpto')
      const other = await useCase.execute(
        c.principal,
        [{ slug: 'modelo-a', quantity: 1 }],
        'xpto'
      )
      expect(other.code).not.toBe(first.code)
      expect((await itens(other.code))[0].discount).toBe('10.00')
    })

    it('apagar a regra mantém o pedido com o nome e o código gravados (rule_id nulo)', async () => {
      const ruleId = await novaRegra({ name: 'XPTO 10%', code: 'XPTO' })
      const c = await novaCliente()
      const res = await useCase.execute(c.principal, CART, 'xpto')
      await ds.query(`DELETE FROM cart_rules WHERE id = $1`, [ruleId])
      expect(await regras(res.code)).toEqual([
        expect.objectContaining({
          rule_id: null,
          code: 'XPTO',
          name: 'XPTO 10%'
        })
      ])
    })
  }
)
