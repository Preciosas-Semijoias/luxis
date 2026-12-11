import { randomUUID, UUID } from 'crypto'
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException
} from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import {
  ConfirmOrderDto,
  UpdateOrderStatusDto
} from '@/modules/order/application/dtos/order.dto'
import { ConfirmOrderUseCase } from '@/modules/order/application/use-cases/confirm-order.use-case'
import { OrderItem } from '@/modules/order/domain/entities/order-item.entity'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { makeOrder } from './order-fixtures'

const id = () => randomUUID() as UUID

describe('ConfirmOrderUseCase', () => {
  const reseller = makeUser(Role.RESELLER)
  const admin = makeUser(Role.ADMIN)

  const modelA = id()
  const modelB = id()
  const itemA = id()
  const itemB = id()
  const pieceA1 = id()
  const pieceA2 = id()
  const pieceB1 = id()
  const pieceOther = id()

  const mkOrder = (over: Parameters<typeof makeOrder>[0] = {}) =>
    makeOrder({
      resellerId: reseller.id,
      status: OrderStatus.CONTACTED,
      items: [
        new OrderItem(
          itemA,
          modelA,
          2,
          '100.00',
          OrderItemAvailability.HAVE,
          0,
          null,
          null,
          null
        ),
        new OrderItem(
          itemB,
          modelB,
          1,
          '50.00',
          OrderItemAvailability.HAVE,
          0,
          null,
          null,
          null
        )
      ],
      ...over
    })

  const baseDto = (over: Partial<ConfirmOrderDto> = {}): ConfirmOrderDto =>
    Object.assign(new ConfirmOrderDto(), {
      pieces: [
        { itemId: itemA, productIds: [pieceA1, pieceA2] },
        { itemId: itemB, productIds: [pieceB1] }
      ],
      priceMode: 'CURRENT',
      saleDate: new Date('2026-12-06'),
      paymentMethod: PaymentMethod.PIX,
      numberInstallments: 1,
      installmentsInterval: 0,
      ...over
    })

  const build = (order: ReturnType<typeof makeOrder> | null) => {
    let status = order?.status
    const orders = {
      findById: jest.fn().mockImplementation(async () => {
        return order ? Object.assign(Object.create(order), { status }) : null
      }),
      findProductModelIds: jest.fn().mockResolvedValue(
        new Map<string, string>([
          [pieceA1, modelA],
          [pieceA2, modelA],
          [pieceB1, modelB],
          [pieceOther, modelB]
        ])
      ),
      confirm: jest.fn().mockImplementation(async (_id, from) => {
        if (status !== from) return null
        status = OrderStatus.CONFIRMED
        return order
      }),
      revertConfirmation: jest.fn().mockImplementation(async (_id, prev) => {
        status = prev
        return true
      }),
      saveConfirmedOutcome: jest.fn().mockResolvedValue(undefined)
    }
    const pricing = {
      currentPrices: jest.fn().mockResolvedValue(
        new Map<string, string>([
          [modelA, '120.00'],
          [modelB, '60.00']
        ])
      )
    }
    const promotions = {
      findTargetUsage: jest.fn().mockResolvedValue([]),
      consume: jest.fn().mockResolvedValue(true),
      release: jest.fn().mockResolvedValue(undefined)
    }
    const cartRules = {
      findByIds: jest.fn().mockResolvedValue([]),
      consumeAtomic: jest.fn().mockResolvedValue(true),
      releaseAtomic: jest.fn().mockResolvedValue(undefined),
      updateRedemptionDiscount: jest.fn().mockResolvedValue(undefined)
    }
    const createSale = {
      execute: jest.fn().mockResolvedValue({ id: 'sale-1' })
    }
    const updateStatus = {
      execute: jest.fn().mockImplementation(async (_u, _id, to) => {
        status = to
        return { id: order?.id, status: to }
      })
    }
    return {
      orders,
      pricing,
      promotions,
      createSale,
      updateStatus,
      useCase: new ConfirmOrderUseCase(
        orders as never,
        pricing as never,
        createSale as never,
        updateStatus as never,
        promotions as never,
        cartRules as never
      )
    }
  }

  it('KEEP_ORDER por revendedora dá 403', async () => {
    const order = mkOrder()
    const { useCase, orders } = build(order)
    await expect(
      useCase.execute(
        reseller,
        order.id,
        baseDto({ priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado antes' })
      )
    ).rejects.toBeInstanceOf(ForbiddenException)
    expect(orders.confirm).not.toHaveBeenCalled()
  })

  it('KEEP_ORDER sem motivo dá 400', async () => {
    const order = mkOrder({ resellerId: null })
    const { useCase, orders } = build(order)
    for (const keepPriceReason of [undefined, '', '  abc ']) {
      await expect(
        useCase.execute(
          admin,
          order.id,
          baseDto({ priceMode: 'KEEP_ORDER', keepPriceReason })
        )
      ).rejects.toBeInstanceOf(BadRequestException)
    }
    expect(orders.confirm).not.toHaveBeenCalled()
  })

  it('contagem de peças diferente de quantidade menos retirada dá 400', async () => {
    const order = mkOrder()
    const { useCase, orders } = build(order)
    await expect(
      useCase.execute(
        reseller,
        order.id,
        baseDto({
          pieces: [
            { itemId: itemA, productIds: [pieceA1] },
            { itemId: itemB, productIds: [pieceB1] }
          ]
        })
      )
    ).rejects.toBeInstanceOf(BadRequestException)
    // com retirada, a contagem esperada cai
    await expect(
      useCase.execute(
        reseller,
        order.id,
        baseDto({
          retired: [{ itemId: itemA, quantity: 1 }],
          pieces: [
            { itemId: itemA, productIds: [pieceA1, pieceA2] },
            { itemId: itemB, productIds: [pieceB1] }
          ]
        })
      )
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(orders.confirm).not.toHaveBeenCalled()
  })

  it('retirada inválida (item de outro pedido ou fora de 0..quantidade) dá 400', async () => {
    const order = mkOrder()
    const { useCase } = build(order)
    for (const retired of [
      [{ itemId: id(), quantity: 1 }],
      [{ itemId: itemB, quantity: 2 }],
      [{ itemId: itemB, quantity: -1 }]
    ]) {
      await expect(
        useCase.execute(reseller, order.id, baseDto({ retired }))
      ).rejects.toBeInstanceOf(BadRequestException)
    }
  })

  it('peça de outro modelo dá 400', async () => {
    const order = mkOrder()
    const { useCase, orders } = build(order)
    await expect(
      useCase.execute(
        reseller,
        order.id,
        baseDto({
          pieces: [
            { itemId: itemA, productIds: [pieceA1, pieceOther] },
            { itemId: itemB, productIds: [pieceB1] }
          ]
        })
      )
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(orders.confirm).not.toHaveBeenCalled()
  })

  it('tudo retirado dá 400 sugerindo marcar como Perdido', async () => {
    const order = mkOrder()
    const { useCase, orders } = build(order)
    const err = await useCase
      .execute(
        reseller,
        order.id,
        baseDto({
          retired: [
            { itemId: itemA, quantity: 2 },
            { itemId: itemB, quantity: 1 }
          ],
          pieces: []
        })
      )
      .catch((e) => e)
    expect(err).toBeInstanceOf(BadRequestException)
    expect(String(err.message)).toMatch(/Perdido/)
    expect(orders.confirm).not.toHaveBeenCalled()
  })

  it('confirmação parcial grava retiredQuantity, cria a venda só com as peças escolhidas e total recalculado', async () => {
    const order = mkOrder()
    const { useCase, orders, createSale, pricing } = build(order)
    const result = await useCase.execute(
      reseller,
      order.id,
      baseDto({
        retired: [{ itemId: itemA, quantity: 1 }],
        pieces: [
          { itemId: itemA, productIds: [pieceA1] },
          { itemId: itemB, productIds: [pieceB1] }
        ]
      })
    )
    expect(result).toEqual({ saleId: 'sale-1' })
    expect(pricing.currentPrices).toHaveBeenCalled()
    expect(orders.confirm).toHaveBeenCalledWith(
      order.id,
      OrderStatus.CONTACTED,
      expect.any(Date),
      null,
      [{ itemId: itemA, quantity: 1 }]
    )
    const [dto, user, extras] = createSale.execute.mock.calls[0]
    expect(user).toBe(reseller)
    expect(dto.productIds).toEqual([pieceA1, pieceB1])
    expect(dto.customerId).toBe(order.customerId)
    expect(dto.paymentMethod).toBe(PaymentMethod.PIX)
    expect(extras.orderId).toBe(order.id)
    // preço atual do modelo: A=120, B=60
    expect([...extras.appliedPrices]).toEqual([
      [pieceA1, '120.00'],
      [pieceB1, '60.00']
    ])
  })

  it('KEEP_ORDER pela administração usa o preço do item e grava o motivo', async () => {
    const order = mkOrder({ resellerId: null })
    const { useCase, orders, createSale } = build(order)
    await useCase.execute(
      admin,
      order.id,
      baseDto({
        priceMode: 'KEEP_ORDER',
        keepPriceReason: ' combinado no zap '
      })
    )
    expect([...createSale.execute.mock.calls[0][2].appliedPrices]).toEqual([
      [pieceA1, '100.00'],
      [pieceA2, '100.00'],
      [pieceB1, '50.00']
    ])
    expect(orders.confirm.mock.calls[0][3]).toBe('combinado no zap')
  })

  it('pedido migrado usa sempre o preço atual, mesmo com KEEP_ORDER da administração', async () => {
    const order = mkOrder({ resellerId: null, migrated: true })
    const { useCase, orders, createSale } = build(order)
    await useCase.execute(
      admin,
      order.id,
      baseDto({ priceMode: 'KEEP_ORDER', keepPriceReason: 'motivo valido' })
    )
    expect(createSale.execute.mock.calls[0][2].appliedPrices.get(pieceA1)).toBe(
      '120.00'
    )
    expect(orders.confirm.mock.calls[0][3]).toBeNull()
  })

  it.each([OrderStatus.CONFIRMED, OrderStatus.LOST, OrderStatus.EXPIRED])(
    'pedido já %s dá 409',
    async (status) => {
      const order = mkOrder({ status })
      const { useCase, orders, createSale } = build(order)
      await expect(
        useCase.execute(reseller, order.id, baseDto())
      ).rejects.toBeInstanceOf(ConflictException)
      expect(orders.confirm).not.toHaveBeenCalled()
      expect(createSale.execute).not.toHaveBeenCalled()
    }
  )

  it('pedido de outra revendedora ou inexistente dá o mesmo 404', async () => {
    const alheio = build(mkOrder({ resellerId: id() }))
    const inexistente = build(null)
    const e1 = await alheio.useCase
      .execute(reseller, id(), baseDto())
      .catch((e) => e)
    const e2 = await inexistente.useCase
      .execute(reseller, id(), baseDto())
      .catch((e) => e)
    expect(e1).toBeInstanceOf(NotFoundException)
    expect(e1.message).toBe(e2.message)
    expect(alheio.createSale.execute).not.toHaveBeenCalled()
  })

  it('de NEW passa por CONTACTED e a cliente entra na carteira', async () => {
    const order = mkOrder({ status: OrderStatus.NEW })
    const { useCase, orders, updateStatus, createSale } = build(order)
    await useCase.execute(reseller, order.id, baseDto())
    // a entrada na carteira é o caminho existente do PATCH para CONTACTED
    expect(updateStatus.execute).toHaveBeenCalledWith(
      reseller,
      order.id,
      OrderStatus.CONTACTED
    )
    expect(orders.confirm.mock.calls[0][1]).toBe(OrderStatus.CONTACTED)
    expect(updateStatus.execute.mock.invocationCallOrder[0]).toBeLessThan(
      createSale.execute.mock.invocationCallOrder[0]
    )
  })

  it('se a criação da venda falha, o status volta ao anterior e o erro sobe', async () => {
    const order = mkOrder()
    const { useCase, orders, createSale } = build(order)
    createSale.execute.mockRejectedValue(new ConflictException('sem estoque'))
    await expect(
      useCase.execute(reseller, order.id, baseDto())
    ).rejects.toBeInstanceOf(ConflictException)
    expect(orders.revertConfirmation).toHaveBeenCalledWith(
      order.id,
      OrderStatus.CONTACTED,
      [
        { itemId: itemA, quantity: 0 },
        { itemId: itemB, quantity: 0 }
      ]
    )
    // venda falhou ANTES de qualquer outra coisa: a ordem é confirmar, vender, reverter
    expect(orders.confirm.mock.invocationCallOrder[0]).toBeLessThan(
      createSale.execute.mock.invocationCallOrder[0]
    )
  })

  it('preço atual zero dá 409 para a revendedora e nada é confirmado', async () => {
    const order = mkOrder()
    const { useCase, orders, pricing, createSale } = build(order)
    pricing.currentPrices.mockResolvedValue(
      new Map<string, string>([
        [modelA, '0.00'],
        [modelB, '60.00']
      ])
    )
    await expect(
      useCase.execute(reseller, order.id, baseDto())
    ).rejects.toBeInstanceOf(ConflictException)
    // o swap vem antes: a confirmação é revertida e nenhuma venda nasce
    expect(orders.revertConfirmation).toHaveBeenCalled()
    expect(createSale.execute).not.toHaveBeenCalled()
  })

  it('preço atual zero não impede a administração de manter o preço do pedido', async () => {
    const order = mkOrder({ resellerId: null })
    const { useCase, pricing, createSale } = build(order)
    pricing.currentPrices.mockResolvedValue(
      new Map<string, string>([
        [modelA, '0.00'],
        [modelB, '0.00']
      ])
    )
    const result = await useCase.execute(
      admin,
      order.id,
      baseDto({ priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado antes' })
    )
    expect(result).toEqual({ saleId: 'sale-1' })
    expect(createSale.execute).toHaveBeenCalled()
  })

  it('se a reversão da confirmação lança, o erro original da venda é o que sobe', async () => {
    const order = mkOrder()
    const { useCase, orders, createSale } = build(order)
    const original = new ConflictException('sem estoque')
    createSale.execute.mockRejectedValue(original)
    orders.revertConfirmation.mockRejectedValue(new Error('banco caiu'))
    await expect(useCase.execute(reseller, order.id, baseDto())).rejects.toBe(
      original
    )
    expect(orders.revertConfirmation).toHaveBeenCalled()
  })

  it('perdeu a corrida da confirmação: 409 e nenhuma venda criada', async () => {
    const order = mkOrder()
    const { useCase, orders, createSale } = build(order)
    orders.confirm.mockResolvedValue(null)
    await expect(
      useCase.execute(reseller, order.id, baseDto())
    ).rejects.toBeInstanceOf(ConflictException)
    expect(createSale.execute).not.toHaveBeenCalled()
    expect(orders.revertConfirmation).not.toHaveBeenCalled()
  })

  describe('limite de unidades da promoção', () => {
    const target = id()
    const promoItem = (quantity = 3) =>
      new OrderItem(
        itemA,
        modelA,
        quantity,
        '80.00',
        OrderItemAvailability.HAVE,
        0,
        '120.00',
        id(),
        target as UUID
      )
    const plainItemB = () =>
      new OrderItem(
        itemB,
        modelB,
        1,
        '50.00',
        OrderItemAvailability.HAVE,
        0,
        null,
        null,
        null
      )
    const promoOrder = (over: Parameters<typeof makeOrder>[0] = {}) =>
      mkOrder({ items: [promoItem(), plainItemB()], ...over })
    const limited = (unitLimit: number | null = 10) => [
      { targetId: target, unitLimit, unitsConsumed: 0 }
    ]
    const three = [pieceA1, pieceA2, pieceOther]
    const dto3 = (over: Partial<ConfirmOrderDto> = {}) =>
      baseDto({
        pieces: [
          { itemId: itemA, productIds: three },
          { itemId: itemB, productIds: [pieceB1] }
        ],
        ...over
      })
    const setup = (order: ReturnType<typeof makeOrder>, unitLimit = 10) => {
      const b = build(order)
      b.orders.findProductModelIds.mockResolvedValue(
        new Map<string, string>([
          [pieceA1, modelA],
          [pieceA2, modelA],
          [pieceOther, modelA],
          [pieceB1, modelB]
        ])
      )
      b.promotions.findTargetUsage.mockResolvedValue(limited(unitLimit))
      return b
    }

    it('consome só as unidades que saem na venda (3 un., 1 retirada: 2)', async () => {
      const order = promoOrder()
      const b = setup(order)
      await b.useCase.execute(
        reseller,
        order.id,
        dto3({
          retired: [{ itemId: itemA, quantity: 1 }],
          pieces: [
            { itemId: itemA, productIds: [pieceA1, pieceA2] },
            { itemId: itemB, productIds: [pieceB1] }
          ]
        })
      )
      expect(b.promotions.consume).toHaveBeenCalledTimes(1)
      expect(b.promotions.consume).toHaveBeenCalledWith(undefined, target, 2)
      expect(b.promotions.release).not.toHaveBeenCalled()
      // consumiu e manteve o preço promocional do item
      expect(
        b.createSale.execute.mock.calls[0][2].appliedPrices.get(pieceA1)
      ).toBe('80.00')
    })

    it('item todo retirado não consome nada', async () => {
      const order = promoOrder()
      const b = setup(order)
      await b.useCase.execute(
        reseller,
        order.id,
        dto3({
          retired: [{ itemId: itemA, quantity: 3 }],
          pieces: [{ itemId: itemB, productIds: [pieceB1] }]
        })
      )
      expect(b.promotions.consume).not.toHaveBeenCalled()
    })

    it('alvo sem limite não consome e mantém o preço do item', async () => {
      const order = promoOrder()
      const b = setup(order)
      b.promotions.findTargetUsage.mockResolvedValue(limited(null))
      await b.useCase.execute(reseller, order.id, dto3())
      expect(b.promotions.consume).not.toHaveBeenCalled()
      expect(
        b.createSale.execute.mock.calls[0][2].appliedPrices.get(pieceA1)
      ).toBe('80.00')
    })

    it('limite esgotado: preço base atual na venda, sem lançar', async () => {
      const order = promoOrder()
      const b = setup(order)
      b.promotions.consume.mockResolvedValue(false)
      const result = await b.useCase.execute(reseller, order.id, dto3())
      expect(result).toEqual({ saleId: 'sale-1' })
      const prices = b.createSale.execute.mock.calls[0][2].appliedPrices
      expect(prices.get(pieceA1)).toBe('120.00')
      expect(prices.get(pieceB1)).toBe('60.00')
      expect(b.promotions.release).not.toHaveBeenCalled()
    })

    it('limite esgotado e preço base zero dá 409 sem confirmar nem ficar com unidades', async () => {
      const order = promoOrder()
      const b = setup(order)
      b.promotions.consume.mockResolvedValue(false)
      b.pricing.currentPrices.mockResolvedValue(
        new Map<string, string>([
          [modelA, '0.00'],
          [modelB, '60.00']
        ])
      )
      await expect(
        b.useCase.execute(reseller, order.id, dto3())
      ).rejects.toBeInstanceOf(ConflictException)
      // o swap vem antes: a falha de preço reverte a confirmação
      expect(b.orders.revertConfirmation).toHaveBeenCalled()
      expect(b.createSale.execute).not.toHaveBeenCalled()
      expect(b.promotions.release).not.toHaveBeenCalled()
    })

    it('uma falha de preço depois de consumir devolve o que já foi consumido', async () => {
      const order = promoOrder()
      const b = setup(order)
      // item B sem preço atual: 409 no segundo item, depois do consumo do primeiro
      b.pricing.currentPrices.mockResolvedValue(
        new Map<string, string>([[modelA, '120.00']])
      )
      await expect(
        b.useCase.execute(reseller, order.id, dto3())
      ).rejects.toBeInstanceOf(ConflictException)
      expect(b.promotions.release).toHaveBeenCalledWith(undefined, target, 3)
      expect(b.orders.revertConfirmation).toHaveBeenCalled()
      expect(b.createSale.execute).not.toHaveBeenCalled()
    })

    it('promoção vencida por tempo continua valendo (a decisão só olha o limite)', async () => {
      const order = promoOrder()
      const b = setup(order)
      await b.useCase.execute(reseller, order.id, dto3())
      expect(
        b.createSale.execute.mock.calls[0][2].appliedPrices.get(pieceA2)
      ).toBe('80.00')
      expect(b.pricing.currentPrices).toHaveBeenCalled()
    })

    it('falha ao criar a venda devolve as unidades junto da reversão', async () => {
      const order = promoOrder()
      const b = setup(order)
      b.createSale.execute.mockRejectedValue(new ConflictException('sem'))
      await expect(
        b.useCase.execute(reseller, order.id, dto3())
      ).rejects.toBeInstanceOf(ConflictException)
      expect(b.orders.revertConfirmation).toHaveBeenCalled()
      expect(b.promotions.release).toHaveBeenCalledTimes(1)
      expect(b.promotions.release).toHaveBeenCalledWith(undefined, target, 3)
    })

    it('CAS que perde a corrida não consome nada nem reverte', async () => {
      const order = promoOrder()
      const b = setup(order)
      b.orders.confirm.mockResolvedValue(null)
      await expect(
        b.useCase.execute(reseller, order.id, dto3())
      ).rejects.toBeInstanceOf(ConflictException)
      expect(b.promotions.consume).not.toHaveBeenCalled()
      expect(b.promotions.release).not.toHaveBeenCalled()
      expect(b.orders.revertConfirmation).not.toHaveBeenCalled()
      expect(b.createSale.execute).not.toHaveBeenCalled()
    })

    it('updateStatus falhando não consome nada', async () => {
      const order = promoOrder({ status: OrderStatus.NEW })
      const b = setup(order)
      const original = new ConflictException('status')
      b.updateStatus.execute.mockRejectedValue(original)
      await expect(b.useCase.execute(reseller, order.id, dto3())).rejects.toBe(
        original
      )
      expect(b.promotions.consume).not.toHaveBeenCalled()
      expect(b.promotions.release).not.toHaveBeenCalled()
      expect(b.orders.confirm).not.toHaveBeenCalled()
    })

    it('consume do segundo item falhando devolve só o do primeiro e sobe o erro original', async () => {
      const target2 = id()
      const second = new OrderItem(
        itemB,
        modelB,
        1,
        '50.00',
        OrderItemAvailability.HAVE,
        0,
        '60.00',
        id(),
        target2 as UUID
      )
      const order = mkOrder({ items: [promoItem(), second] })
      const b = setup(order)
      b.promotions.findTargetUsage.mockResolvedValue([
        ...limited(10),
        { targetId: target2, unitLimit: 10, unitsConsumed: 0 }
      ])
      const original = new Error('banco caiu')
      b.promotions.consume
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(original)
      await expect(b.useCase.execute(reseller, order.id, dto3())).rejects.toBe(
        original
      )
      expect(b.promotions.release).toHaveBeenCalledTimes(1)
      expect(b.promotions.release).toHaveBeenCalledWith(undefined, target, 3)
      expect(b.orders.revertConfirmation).toHaveBeenCalled()
    })

    it('falha ao devolver as unidades é logada e o erro original sobe', async () => {
      const order = promoOrder()
      const b = setup(order)
      const original = new ConflictException('sem estoque')
      b.createSale.execute.mockRejectedValue(original)
      b.promotions.release.mockRejectedValue(new Error('banco caiu'))
      await expect(b.useCase.execute(reseller, order.id, dto3())).rejects.toBe(
        original
      )
      expect(b.orders.revertConfirmation).toHaveBeenCalled()
      expect(b.promotions.release).toHaveBeenCalled()
    })

    it('a reversão falhar não impede a devolução das unidades', async () => {
      const order = promoOrder()
      const b = setup(order)
      b.createSale.execute.mockRejectedValue(new ConflictException('x'))
      b.orders.revertConfirmation.mockRejectedValue(new Error('banco caiu'))
      await expect(
        b.useCase.execute(reseller, order.id, dto3())
      ).rejects.toBeInstanceOf(ConflictException)
      expect(b.promotions.release).toHaveBeenCalledWith(undefined, target, 3)
    })

    it('administração mantendo o preço esgotado não lança e mantém o preço do item', async () => {
      const order = promoOrder({ resellerId: null })
      const b = setup(order)
      b.promotions.consume.mockResolvedValue(false)
      const result = await b.useCase.execute(
        admin,
        order.id,
        dto3({ priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado antes' })
      )
      expect(result).toEqual({ saleId: 'sale-1' })
      expect(b.promotions.consume).toHaveBeenCalledWith(undefined, target, 3)
      expect(
        b.createSale.execute.mock.calls[0][2].appliedPrices.get(pieceA1)
      ).toBe('80.00')
      expect(b.promotions.release).not.toHaveBeenCalled()
    })

    it('administração mantendo o preço que conseguiu consumir devolve se a venda falha', async () => {
      const order = promoOrder({ resellerId: null })
      const b = setup(order)
      b.createSale.execute.mockRejectedValue(new ConflictException('x'))
      await expect(
        b.useCase.execute(
          admin,
          order.id,
          dto3({ priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado antes' })
        )
      ).rejects.toBeInstanceOf(ConflictException)
      expect(b.promotions.release).toHaveBeenCalledWith(undefined, target, 3)
    })

    it('administração mantendo o preço esgotado não devolve nada se a venda falha', async () => {
      const order = promoOrder({ resellerId: null })
      const b = setup(order)
      b.promotions.consume.mockResolvedValue(false)
      b.createSale.execute.mockRejectedValue(new ConflictException('x'))
      await expect(
        b.useCase.execute(
          admin,
          order.id,
          dto3({ priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado antes' })
        )
      ).rejects.toBeInstanceOf(ConflictException)
      expect(b.promotions.release).not.toHaveBeenCalled()
    })

    it('item que mantém a promoção sai no menor entre o do pedido e o base atual', async () => {
      const order = promoOrder()
      const b = setup(order)
      // base caiu para 70, abaixo do promocional (80)
      b.pricing.currentPrices.mockResolvedValue(
        new Map<string, string>([
          [modelA, '70.00'],
          [modelB, '60.00']
        ])
      )
      await b.useCase.execute(reseller, order.id, dto3())
      const prices = b.createSale.execute.mock.calls[0][2].appliedPrices
      expect(prices.get(pieceA1)).toBe('70.00')
    })

    it('item que mantém a promoção com o base acima do promocional segue no preço do pedido', async () => {
      const order = promoOrder()
      const b = setup(order)
      b.pricing.currentPrices.mockResolvedValue(
        new Map<string, string>([
          [modelA, '120.00'],
          [modelB, '60.00']
        ])
      )
      await b.useCase.execute(reseller, order.id, dto3())
      expect(
        b.createSale.execute.mock.calls[0][2].appliedPrices.get(pieceA1)
      ).toBe('80.00')
    })

    it('KEEP_ORDER da administração mantém o preço do pedido mesmo acima do base atual', async () => {
      const order = promoOrder({ resellerId: null })
      const b = setup(order)
      b.pricing.currentPrices.mockResolvedValue(
        new Map<string, string>([
          [modelA, '70.00'],
          [modelB, '60.00']
        ])
      )
      await b.useCase.execute(
        admin,
        order.id,
        dto3({ priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado antes' })
      )
      expect(
        b.createSale.execute.mock.calls[0][2].appliedPrices.get(pieceA1)
      ).toBe('80.00')
    })

    it('item sem promoção não toca no repositório de promoções', async () => {
      const order = mkOrder()
      const b = build(order)
      await b.useCase.execute(reseller, order.id, baseDto())
      expect(b.promotions.findTargetUsage).not.toHaveBeenCalled()
      expect(b.promotions.consume).not.toHaveBeenCalled()
    })
  })
})

describe('PATCH status', () => {
  const check = async (status: string) =>
    validate(plainToInstance(UpdateOrderStatusDto, { status }))

  it('PATCH status com CONFIRMED dá 400 (a confirmação tem rota própria)', async () => {
    expect((await check('CONFIRMED')).length).toBeGreaterThan(0)
    expect(await check('CONTACTED')).toHaveLength(0)
    expect(await check('LOST')).toHaveLength(0)
  })
})
