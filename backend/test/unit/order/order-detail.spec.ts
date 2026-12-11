import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { randomUUID, UUID } from 'crypto'
import { NotFoundException } from '@nestjs/common'
import { GetOrderUseCase } from '@/modules/order/application/use-cases/get-order.use-case'
import { SetOrderItemAvailabilityUseCase } from '@/modules/order/application/use-cases/set-order-item-availability.use-case'
import { OrderAppliedRule } from '@/modules/order/domain/entities/order-applied-rule.entity'
import { OrderItem } from '@/modules/order/domain/entities/order-item.entity'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { collectKeys, makeOrder, SETTINGS } from './order-fixtures'

const A = OrderItemAvailability

describe('detalhe do pedido e conferência por item', () => {
  const reseller = makeUser(Role.RESELLER)
  const other = makeUser(Role.RESELLER)
  const admin = makeUser(Role.ADMIN)

  const brinco = randomUUID() as UUID
  const anel = randomUUID() as UUID
  const item = (
    modelId: UUID,
    quantity: number,
    unitPrice: string,
    availability = A.UNKNOWN
  ) =>
    new OrderItem(
      randomUUID() as UUID,
      modelId,
      quantity,
      unitPrice,
      availability,
      0,
      null,
      null,
      null
    )

  const build = (
    over: { resellerId?: UUID | null; items?: OrderItem[] } = {}
  ) => {
    const items = over.items ?? [
      item(brinco, 2, '10.00'),
      item(anel, 1, '25.50')
    ]
    const order = makeOrder({
      resellerId: over.resellerId === undefined ? reseller.id : over.resellerId,
      items
    })
    const orders = {
      findById: jest
        .fn()
        .mockImplementation(async (id: string) =>
          id === order.id ? order : null
        ),
      findDetail: jest.fn().mockImplementation(async (id: string) =>
        id === order.id
          ? {
              order,
              customerId: order.customerId,
              customerName: 'Maria Souza',
              customerPhone: '11987654321',
              itemNames: { [brinco]: 'Brinco Lua', [anel]: 'Anel Sol' },
              promotionNames: { 'promo-1': 'Semana do Brinco' }
            }
          : null
      ),
      nearbyHolders: jest
        .fn()
        .mockResolvedValue([
          { modelId: anel, resellerName: 'Ana Perto', units: 3 }
        ]),
      setItemAvailability: jest
        .fn()
        .mockImplementation(
          async (
            orderId: string,
            itemId: string,
            availability: OrderItemAvailability
          ) => {
            const it = order.items.find((i) => i.id === itemId)
            if (orderId !== order.id || !it) return false
            const idx = order.items.indexOf(it)
            order.items[idx] = new OrderItem(
              it.id,
              it.productModelId,
              it.quantity,
              it.unitPrice,
              availability,
              it.retiredQuantity,
              it.basePrice,
              it.promotionId,
              it.promotionTargetId
            )
            return true
          }
        )
    }
    const siteSettings = { get: jest.fn().mockResolvedValue({ ...SETTINGS }) }
    const get = new GetOrderUseCase(orders as never, siteSettings as never)
    const set = new SetOrderItemAvailabilityUseCase(orders as never, get)
    return { order, orders, get, set }
  }

  it('revendedora lê detalhe do próprio pedido e recebe 404 no de outra', async () => {
    const { order, get } = build()
    const dto = await get.execute(reseller, order.id)
    expect(dto.id).toBe(order.id)
    expect(dto.code).toBe('AB23CD')
    expect(dto.customer).toEqual({
      id: order.customerId,
      name: 'Maria Souza',
      phone: '11987654321'
    })
    expect(dto.assignedTo).toBe('RESELLER')
    await expect(get.execute(other, order.id)).rejects.toBeInstanceOf(
      NotFoundException
    )
    // pedido da administração também é 404 para revendedora
    const adm = build({ resellerId: null })
    await expect(get.execute(reseller, adm.order.id)).rejects.toBeInstanceOf(
      NotFoundException
    )
    await expect(get.execute(reseller, randomUUID())).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  it('administração lê qualquer pedido', async () => {
    for (const resellerId of [reseller.id, null]) {
      const { order, get } = build({ resellerId })
      const dto = await get.execute(admin, order.id)
      expect(dto.assignedTo).toBe(resellerId ? 'RESELLER' : 'ADMIN')
    }
  })

  it('total é a soma de quantidade × unitPrice', async () => {
    const { order, get } = build()
    const dto = await get.execute(admin, order.id)
    expect(dto.total).toBe('45.50')
    expect(dto.items.map((i) => [i.name, i.lineTotal])).toEqual([
      ['Brinco Lua', '20.00'],
      ['Anel Sol', '25.50']
    ])
    expect(dto.items[0]).toMatchObject({
      productModelId: brinco,
      quantity: 2,
      unitPrice: '10.00',
      availability: A.UNKNOWN,
      retiredQuantity: 0
    })
  })

  it('item mostra basePrice e promotion { name } quando há promoção; item legado vem sem', async () => {
    const promo = new OrderItem(
      randomUUID() as UUID,
      brinco,
      2,
      '6.00',
      A.UNKNOWN,
      0,
      '10.00',
      'promo-1' as UUID,
      randomUUID() as UUID
    )
    const regular = item(brinco, 3, '10.00')
    const { order, get } = build({ items: [promo, regular] })
    const dto = await get.execute(admin, order.id)
    expect(dto.items[0]).toMatchObject({
      unitPrice: '6.00',
      basePrice: '10.00',
      promotion: { name: 'Semana do Brinco' }
    })
    expect(dto.items[1].basePrice).toBeNull()
    expect(dto.items[1].promotion).toBeNull()
    expect(dto.total).toBe('42.00')
  })

  it('marcar MISSING só é aceito pela dona do pedido ou pela administração', async () => {
    const own = build()
    const dto = await own.set.execute(
      reseller,
      own.order.id,
      own.order.items[1].id,
      A.MISSING
    )
    expect(dto.items[1].availability).toBe(A.MISSING)

    const adm = build()
    await expect(
      adm.set.execute(admin, adm.order.id, adm.order.items[0].id, A.HAVE)
    ).resolves.toBeDefined()

    const foreign = build()
    await expect(
      foreign.set.execute(
        other,
        foreign.order.id,
        foreign.order.items[0].id,
        A.MISSING
      )
    ).rejects.toBeInstanceOf(NotFoundException)
    expect(foreign.orders.setItemAvailability).not.toHaveBeenCalled()

    const adminOwned = build({ resellerId: null })
    await expect(
      adminOwned.set.execute(
        reseller,
        adminOwned.order.id,
        adminOwned.order.items[0].id,
        A.MISSING
      )
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('itemId de outro pedido ou inexistente dá 404', async () => {
    const { order, set, orders } = build()
    await expect(
      set.execute(reseller, order.id, randomUUID(), A.HAVE)
    ).rejects.toBeInstanceOf(NotFoundException)
    expect(orders.setItemAvailability).not.toHaveBeenCalled()
  })

  it('só muda availability: a quantidade retirada não é tocada', async () => {
    const withRetired = new OrderItem(
      randomUUID() as UUID,
      anel,
      3,
      '5.00',
      A.UNKNOWN,
      2,
      null,
      null,
      null
    )
    const { order, set } = build({ items: [withRetired] })
    const dto = await set.execute(reseller, order.id, withRetired.id, A.HAVE)
    expect(dto.items[0]).toMatchObject({
      availability: A.HAVE,
      retiredQuantity: 2
    })
  })

  it('nearby só aparece em itens MISSING, nunca traz a revendedora dona, nem telefone, nem distância', async () => {
    const { order, orders, get } = build({
      items: [
        item(brinco, 1, '10.00', A.HAVE),
        item(anel, 1, '25.50', A.MISSING)
      ]
    })
    const dto = await get.execute(reseller, order.id)
    expect(dto.items[0].nearby).toEqual([])
    expect(dto.items[1].nearby).toEqual([
      { resellerName: 'Ana Perto', units: 3 }
    ])
    // só os modelos MISSING são consultados, excluindo a dona, no raio do site
    expect(orders.nearbyHolders).toHaveBeenCalledWith({
      customerId: order.customerId,
      excludeResellerId: reseller.id,
      modelIds: [anel],
      radiusKm: SETTINGS.radiusKm
    })
    const keys = collectKeys(JSON.parse(JSON.stringify(dto.items[1].nearby)))
    expect([...keys].sort()).toEqual(['resellerName', 'units'])
    // sem item MISSING, nem consulta
    const none = build()
    await none.get.execute(admin, none.order.id)
    expect(none.orders.nearbyHolders).not.toHaveBeenCalled()
  })

  it('nearby funciona para pedido da administração (sem dona a excluir)', async () => {
    const { order, orders, get } = build({
      resellerId: null,
      items: [item(anel, 1, '25.50', A.MISSING)]
    })
    await get.execute(admin, order.id)
    expect(orders.nearbyHolders).toHaveBeenCalledWith(
      expect.objectContaining({ excludeResellerId: null })
    )
  })

  it('o detalhe não vaza e-mail, CPF, distância nem forma de atribuição', async () => {
    const { order, get } = build()
    const keys = collectKeys(
      JSON.parse(JSON.stringify(await get.execute(reseller, order.id)))
    )
    for (const k of [
      'email',
      'cpf',
      'cpfMask',
      'distanceKm',
      'assignedBy',
      'lat',
      'lng',
      'resellerId'
    ]) {
      expect(keys.has(k)).toBe(false)
    }
  })

  describe('descontos das regras de carrinho', () => {
    it('itens expõem discount, o total desconta e o pedido expõe appliedRules', async () => {
      const withDiscount = new OrderItem(
        randomUUID() as UUID,
        brinco,
        2,
        '10.00',
        A.UNKNOWN,
        0,
        null,
        null,
        null,
        '3.00'
      )
      const plain = item(anel, 1, '25.50')
      const { order, get, orders } = build({ items: [withDiscount, plain] })
      const record = await orders.findDetail(order.id)
      const detail = {
        ...record,
        order: makeOrder({
          ...order,
          items: [withDiscount, plain],
          appliedRules: [
            new OrderAppliedRule('XPTO', 'XPTO 15%', '3.00'),
            new OrderAppliedRule(null, 'Compre 2', '0.00')
          ]
        })
      }
      orders.findDetail.mockResolvedValueOnce(detail)
      const dto = await get.execute(admin, order.id)
      const [a, b] = dto.items
      expect(a.discount).toBe('3.00')
      expect(a.lineTotal).toBe('17.00')
      expect(b.discount).toBe('0.00')
      expect(b.lineTotal).toBe('25.50')
      expect(dto.total).toBe('42.50')
      expect(dto.appliedRules).toEqual([
        { code: 'XPTO', name: 'XPTO 15%', discount: '3.00' },
        { code: null, name: 'Compre 2', discount: '0.00' }
      ])
    })

    it('CONFIRMED com desfecho gravado: usa o desconto da venda, só as peças vendidas e esconde a regra perdida', async () => {
      const sold = new OrderItem(
        randomUUID() as UUID,
        brinco,
        3,
        '10.00',
        A.UNKNOWN,
        1,
        null,
        null,
        null,
        '3.00',
        '1.00'
      )
      const { order, get, orders } = build({ items: [sold] })
      const record = await orders.findDetail(order.id)
      orders.findDetail.mockResolvedValueOnce({
        ...record,
        order: makeOrder({
          ...order,
          status: OrderStatus.CONFIRMED,
          items: [sold],
          appliedRules: [
            new OrderAppliedRule('A', 'Fica', '2.00', null, 'r1', '1.00'),
            new OrderAppliedRule('B', 'Perdida', '1.00', null, 'r2', '0.00')
          ]
        })
      })
      const dto = await get.execute(admin, order.id)
      expect(dto.items[0].discount).toBe('1.00')
      // 2 peças vendidas × 10,00 − 1,00
      expect(dto.items[0].lineTotal).toBe('19.00')
      expect(dto.total).toBe('19.00')
      expect(dto.appliedRules).toEqual([
        { code: 'A', name: 'Fica', discount: '1.00' }
      ])
    })

    it('pedido sem regras: appliedRules vazio e discount 0.00', async () => {
      const { order, get } = build()
      const dto = await get.execute(admin, order.id)
      expect(dto.appliedRules).toEqual([])
      expect(dto.items.every((i) => i.discount === '0.00')).toBe(true)
    })
  })
})
