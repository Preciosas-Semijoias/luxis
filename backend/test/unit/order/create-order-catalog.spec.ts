import { createHash } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { CreateOrderDto } from '@/modules/order/application/dtos/order.dto'
import {
  CatalogUnavailableException,
  CreateOrderUseCase,
  ItemsUnavailableException
} from '@/modules/order/application/use-cases/create-order.use-case'
import { orderItemsKey } from '@/modules/order/domain/services/order-idempotency'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { makeCustomer, makeOrder, SETTINGS } from './order-fixtures'

describe('CreateOrderUseCase: pedido pelo link da revendedora', () => {
  const principal = { sub: 'sub-1', email: 'x@example.com' }
  const CODE = 'abcdefghjkmn'
  const OWNER = {
    resellerId: 'reseller-dona',
    firstName: 'Ana',
    phone: '(21) 97777-6666'
  }
  const MODELS: Record<string, { modelId: string; name: string }> = {
    brinco: { modelId: 'model-brinco', name: 'Brinco Lua' },
    anel: { modelId: 'model-anel', name: 'Anel Sol' },
    colar: { modelId: 'model-colar', name: 'Colar Mar' }
  }

  const build = (
    over: {
      owner?: typeof OWNER | null
      /** ids de modelo no estoque da dona (padrão: todos) */
      held?: string[]
      /** ids de modelo que a cotação recusa */
      unavailable?: string[]
      customer?: ReturnType<typeof makeCustomer>
    } = {}
  ) => {
    const customer = over.customer ?? makeCustomer()
    const customers = {
      findByCognitoSub: jest.fn().mockResolvedValue(customer)
    }
    const orders = {
      findModelsBySlugs: jest
        .fn()
        .mockImplementation(async (slugs: string[]) =>
          slugs
            .filter((slug) => MODELS[slug])
            .map((slug) => ({ slug, ...MODELS[slug] }))
        ),
      routeAndCreate: jest.fn().mockImplementation(async (command) => ({
        order: makeOrder({
          code: 'K7M2QX',
          resellerId: command.catalogOwner?.id ?? null
        }),
        reused: false,
        resellerPhone: command.catalogOwner?.phone ?? null
      }))
    }
    const pricing = {
      quoteCart: jest.fn().mockImplementation(async ({ lines }) => ({
        applied: [],
        hints: [],
        subtotal: '0.00',
        total: '0.00',
        unavailable: over.unavailable ?? [],
        lines: lines
          .filter(
            (l: { productModelId: string }) =>
              !(over.unavailable ?? []).includes(l.productModelId)
          )
          .map((l: object) => ({
            ...l,
            unitPrice: '10.00',
            basePrice: '10.00',
            promotionId: null,
            promotionTargetId: null,
            discountCents: 0,
            lineTotal: '0.00'
          }))
      }))
    }
    const catalogs = {
      findActiveOwner: jest
        .fn()
        .mockResolvedValue(over.owner === undefined ? OWNER : over.owner),
      findHeldModelIds: jest
        .fn()
        .mockImplementation(
          async (_id: string, ids: string[]) =>
            new Set(ids.filter((id) => !over.held || over.held.includes(id)))
        )
    }
    const useCase = new CreateOrderUseCase(
      customers as never,
      { get: jest.fn().mockResolvedValue(SETTINGS) } as never,
      orders as never,
      pricing as never,
      catalogs as never
    )
    return { useCase, customer, orders, pricing, catalogs }
  }

  const ONE = [{ slug: 'brinco', quantity: 1 }]

  it('pedido com catalogCode vai para a dona, assignedTo RESELLER, waUrl com o número dela', async () => {
    const { useCase, customer, orders, pricing, catalogs } = build()
    const res = await useCase.execute(principal, ONE, null, CODE)
    expect(catalogs.findActiveOwner).toHaveBeenCalledWith(CODE)
    expect(catalogs.findHeldModelIds).toHaveBeenCalledWith(OWNER.resellerId, [
      'model-brinco'
    ])
    expect(orders.routeAndCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        catalogOwner: { id: OWNER.resellerId, phone: OWNER.phone }
      })
    )
    // a reserva excluída da cotação é só a do canal deste link
    expect(pricing.quoteCart).toHaveBeenCalledWith(
      expect.objectContaining({
        exclude: expect.objectContaining({
          customerId: customer.id,
          catalogResellerId: OWNER.resellerId
        })
      })
    )
    expect(res.assignedTo).toBe('RESELLER')
    expect(res.waUrl.startsWith('https://wa.me/5521977776666?')).toBe(true)
  })

  it('sem catalogCode o fluxo geral não consulta o link nem marca canal', async () => {
    const { useCase, orders, pricing, catalogs } = build()
    await useCase.execute(principal, ONE)
    expect(catalogs.findActiveOwner).not.toHaveBeenCalled()
    expect(catalogs.findHeldModelIds).not.toHaveBeenCalled()
    expect(orders.routeAndCreate.mock.calls[0][0]).not.toHaveProperty(
      'catalogOwner'
    )
    expect(pricing.quoteCart.mock.calls[0][0].exclude).not.toHaveProperty(
      'catalogResellerId'
    )
  })

  it('código desativado: CATALOG_UNAVAILABLE e nenhum pedido', async () => {
    const { useCase, orders, pricing } = build({ owner: null })
    const err = await useCase
      .execute(principal, ONE, null, CODE)
      .catch((e) => e)
    expect(err).toBeInstanceOf(CatalogUnavailableException)
    expect(err).toBeInstanceOf(ConflictException)
    expect(err.getStatus()).toBe(409)
    expect(err.name).toBe('CATALOG_UNAVAILABLE')
    expect(err.message).toBe(
      'Este catálogo não está mais disponível. Fale com quem te enviou.'
    )
    expect(pricing.quoteCart).not.toHaveBeenCalled()
    expect(orders.routeAndCreate).not.toHaveBeenCalled()
  })

  it('o perfil é checado antes do link', async () => {
    const { useCase, catalogs } = build({
      customer: makeCustomer({ status: CustomerStatus.PENDING_PROFILE })
    })
    await useCase.execute(principal, ONE, null, CODE).catch(() => undefined)
    expect(catalogs.findActiveOwner).not.toHaveBeenCalled()
  })

  it('peça que a dona não tem: ITEMS_UNAVAILABLE com o slug', async () => {
    const { useCase, orders } = build({
      held: ['model-anel'],
      unavailable: ['model-anel']
    })
    const err = await useCase
      .execute(
        principal,
        [
          { slug: 'colar', quantity: 1 },
          { slug: 'anel', quantity: 1 },
          { slug: 'sumiu', quantity: 1 },
          { slug: 'brinco', quantity: 1 }
        ],
        null,
        CODE
      )
      .catch((e) => e)
    expect(err).toBeInstanceOf(ItemsUnavailableException)
    // na ordem pedida
    expect(err.unavailableSlugs).toEqual(['colar', 'anel', 'sumiu', 'brinco'])
    expect(orders.routeAndCreate).not.toHaveBeenCalled()
  })

  it('quantidade acima do estoque dela é aceita', async () => {
    const { useCase, orders } = build()
    await useCase.execute(
      principal,
      [{ slug: 'brinco', quantity: 20 }],
      null,
      CODE
    )
    expect(orders.routeAndCreate.mock.calls[0][0].lines[0].quantity).toBe(20)
  })

  it('o DTO só aceita código no formato do link', () => {
    const errors = (catalogCode: unknown) =>
      validateSync(
        plainToInstance(CreateOrderDto, { items: ONE, catalogCode })
      ).map((e) => e.property)
    expect(errors(CODE)).toEqual([])
    expect(errors(undefined)).toEqual([])
    for (const bad of ['', 'ABCDEFGHJKMN', 'abc', `${CODE}a`, 'abcdefghjkm1'])
      expect(errors(bad)).toEqual(['catalogCode'])
  })

  it('chave sem catalogResellerId é igual à anterior', () => {
    const lines = [{ productModelId: 'id', quantity: 1 }]
    const md5 = (s: string) => createHash('md5').update(s).digest('hex')
    expect(orderItemsKey(lines)).toBe(md5('id:1'))
    expect(orderItemsKey(lines, { catalogResellerId: null })).toBe(md5('id:1'))
    expect(orderItemsKey(lines, { catalogResellerId: 'r1' })).toBe(
      md5('id:1#l:r1')
    )
    expect(
      orderItemsKey(lines, {
        couponCode: 'x',
        ruleIds: ['b', 'a'],
        catalogResellerId: 'r1'
      })
    ).toBe(md5('id:1#c:X#r:a,b#l:r1'))
  })
})
