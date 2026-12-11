import { randomUUID, UUID } from 'crypto'
import { PreviewOrderConfirmationUseCase } from '@/modules/order/application/use-cases/preview-order-confirmation.use-case'
import { OrderItem } from '@/modules/order/domain/entities/order-item.entity'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { makeOrder } from './order-fixtures'

const id = () => randomUUID() as UUID

describe('PreviewOrderConfirmationUseCase com promoção', () => {
  const reseller = makeUser(Role.RESELLER)
  const model = id()
  const target = id()
  const mk = (quantity: number, retired = 0, withPromo = true) =>
    makeOrder({
      resellerId: reseller.id,
      status: OrderStatus.NEW,
      items: [
        new OrderItem(
          id(),
          model,
          quantity,
          '80.00',
          OrderItemAvailability.HAVE,
          retired,
          '120.00',
          withPromo ? id() : null,
          withPromo ? (target as UUID) : null
        )
      ]
    })
  const build = (
    order: ReturnType<typeof makeOrder>,
    usage: {
      unitLimit: number | null
      unitsConsumed: number
    }[]
  ) => {
    const orders = {
      findDetail: jest
        .fn()
        .mockResolvedValue({ order, itemNames: { [model]: 'Anel' } })
    }
    const pricing = {
      currentPrices: jest.fn().mockResolvedValue(new Map([[model, '120.00']]))
    }
    const promotions = {
      findTargetUsage: jest
        .fn()
        .mockResolvedValue(usage.map((u) => ({ targetId: target, ...u }))),
      consume: jest.fn(),
      release: jest.fn()
    }
    return {
      orders,
      promotions,
      useCase: new PreviewOrderConfirmationUseCase(
        orders as never,
        pricing as never,
        promotions as never,
        { findByIds: jest.fn().mockResolvedValue([]) } as never
      )
    }
  }

  it('cabe no que resta: mantém o preço do pedido, sem consumir', async () => {
    const order = mk(3)
    const { useCase, promotions } = build(order, [
      { unitLimit: 5, unitsConsumed: 1 }
    ])
    const r = await useCase.execute(reseller, order.id)
    expect(r.lines[0]).toMatchObject({
      currentUnitPrice: '80.00',
      changed: false,
      limitExhausted: false
    })
    expect(promotions.consume).not.toHaveBeenCalled()
    expect(promotions.findTargetUsage).toHaveBeenCalledWith([target])
  })

  it('não cabe: preço base e limitExhausted', async () => {
    const order = mk(3)
    const { useCase } = build(order, [{ unitLimit: 5, unitsConsumed: 3 }])
    const r = await useCase.execute(reseller, order.id)
    expect(r.lines[0]).toMatchObject({
      currentUnitPrice: '120.00',
      changed: true,
      limitExhausted: true
    })
    expect(r.changed).toBe(true)
  })

  it('só conta quantidade menos retirada', async () => {
    const order = mk(3, 1)
    const { useCase } = build(order, [{ unitLimit: 5, unitsConsumed: 3 }])
    const r = await useCase.execute(reseller, order.id)
    expect(r.lines[0].limitExhausted).toBe(false)
  })

  it('alvo sem limite mantém o preço', async () => {
    const order = mk(3)
    const { useCase } = build(order, [{ unitLimit: null, unitsConsumed: 0 }])
    const r = await useCase.execute(reseller, order.id)
    expect(r.lines[0]).toMatchObject({
      currentUnitPrice: '80.00',
      limitExhausted: false
    })
  })

  it('sem promoção não consulta o repositório de promoções', async () => {
    const order = mk(1, 0, false)
    const { useCase, promotions } = build(order, [])
    const r = await useCase.execute(reseller, order.id)
    expect(promotions.findTargetUsage).not.toHaveBeenCalled()
    expect(r.lines[0].currentUnitPrice).toBe('120.00')
    expect(r.lines[0].limitExhausted).toBe(false)
  })
})
