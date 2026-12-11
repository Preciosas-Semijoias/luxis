import { randomUUID } from 'crypto'
import {
  BadRequestException,
  ConflictException,
  NotFoundException
} from '@nestjs/common'
import { UpdateOrderStatusUseCase } from '@/modules/order/application/use-cases/update-order-status.use-case'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { makeOrder } from './order-fixtures'

describe('UpdateOrderStatusUseCase', () => {
  const reseller = makeUser(Role.RESELLER)
  const other = makeUser(Role.RESELLER)
  const admin = makeUser(Role.ADMIN)

  const build = (order: ReturnType<typeof makeOrder> | null) => {
    const orders = {
      findById: jest.fn().mockResolvedValue(order),
      transition: jest
        .fn()
        .mockImplementation(async (id, _from, to) =>
          order ? makeOrder({ id: order.id, status: to }) : null
        )
    }
    const portfolio = {
      addCustomerOnOrderHandled: jest.fn().mockResolvedValue(undefined)
    }
    return {
      orders,
      portfolio,
      useCase: new UpdateOrderStatusUseCase(orders as never, portfolio as never)
    }
  }

  describe('transições', () => {
    it('NEW → CONTACTED → LOST pela dona', async () => {
      const novo = makeOrder({ resellerId: reseller.id })
      const a = build(novo)
      await expect(
        a.useCase.execute(reseller, novo.id, OrderStatus.CONTACTED)
      ).resolves.toEqual({ id: novo.id, status: OrderStatus.CONTACTED })

      const contatado = makeOrder({
        resellerId: reseller.id,
        status: OrderStatus.CONTACTED
      })
      const b = build(contatado)
      await expect(
        b.useCase.execute(reseller, contatado.id, OrderStatus.LOST)
      ).resolves.toMatchObject({ status: OrderStatus.LOST })
    })

    it.each([OrderStatus.CONTACTED, OrderStatus.CONFIRMED])(
      'CONFIRMED não é aceito aqui (só pela confirmação): 400 e nada é gravado (de %s)',
      async (from) => {
        const order = makeOrder({ resellerId: reseller.id, status: from })
        const { useCase, orders, portfolio } = build(order)
        await expect(
          useCase.execute(reseller, order.id, OrderStatus.CONFIRMED)
        ).rejects.toBeInstanceOf(BadRequestException)
        expect(orders.transition).not.toHaveBeenCalled()
        expect(portfolio.addCustomerOnOrderHandled).not.toHaveBeenCalled()
      }
    )

    it.each([
      [OrderStatus.NEW, OrderStatus.LOST],
      [OrderStatus.CONTACTED, OrderStatus.CONTACTED],
      [OrderStatus.CONFIRMED, OrderStatus.CONTACTED],
      [OrderStatus.LOST, OrderStatus.CONTACTED],
      [OrderStatus.EXPIRED, OrderStatus.CONTACTED]
    ])('%s → %s: 409 e nada é gravado', async (from, to) => {
      const order = makeOrder({ resellerId: reseller.id, status: from })
      const { useCase, orders, portfolio } = build(order)
      await expect(
        useCase.execute(reseller, order.id, to)
      ).rejects.toBeInstanceOf(ConflictException)
      expect(orders.transition).not.toHaveBeenCalled()
      expect(portfolio.addCustomerOnOrderHandled).not.toHaveBeenCalled()
    })

    it('perdeu a corrida (status mudou no meio): 409', async () => {
      const order = makeOrder({ resellerId: reseller.id })
      const { useCase, orders } = build(order)
      orders.transition.mockResolvedValue(null)
      await expect(
        useCase.execute(reseller, order.id, OrderStatus.CONTACTED)
      ).rejects.toBeInstanceOf(ConflictException)
    })
  })

  describe('autorização', () => {
    it('order de OUTRA revendedora: 404, idêntico ao inexistente, e nada é alterado', async () => {
      const order = makeOrder({ resellerId: other.id })
      const alheio = build(order)
      const inexistente = build(null)

      const e1 = await alheio.useCase
        .execute(reseller, order.id, OrderStatus.CONTACTED)
        .catch((e) => e)
      const e2 = await inexistente.useCase
        .execute(reseller, randomUUID(), OrderStatus.CONTACTED)
        .catch((e) => e)

      expect(e1).toBeInstanceOf(NotFoundException)
      expect(e2).toBeInstanceOf(NotFoundException)
      expect(e1.getStatus()).toBe(e2.getStatus())
      expect(e1.message).toBe(e2.message)
      expect(alheio.orders.transition).not.toHaveBeenCalled()
      expect(alheio.portfolio.addCustomerOnOrderHandled).not.toHaveBeenCalled()
    })

    it('order da administração (sem revendedora): revendedora recebe 404', async () => {
      const order = makeOrder({ resellerId: null })
      const { useCase, orders } = build(order)
      await expect(
        useCase.execute(reseller, order.id, OrderStatus.CONTACTED)
      ).rejects.toBeInstanceOf(NotFoundException)
      expect(orders.transition).not.toHaveBeenCalled()
    })

    it('administração altera qualquer order (de revendedora e da administração)', async () => {
      const deRev = makeOrder({ resellerId: other.id })
      const r = build(deRev)
      await expect(
        r.useCase.execute(admin, deRev.id, OrderStatus.CONTACTED)
      ).resolves.toMatchObject({ status: OrderStatus.CONTACTED })

      const daAdmin = makeOrder({ resellerId: null })
      const a = build(daAdmin)
      await expect(
        a.useCase.execute(admin, daAdmin.id, OrderStatus.CONTACTED)
      ).resolves.toMatchObject({ status: OrderStatus.CONTACTED })
    })
  })

  describe('carteira (ADR-5): addCustomerOnOrderHandled', () => {
    it('CONTACTED chama com a revendedora dona e a cliente do pedido', async () => {
      const order = makeOrder({ resellerId: reseller.id })
      const { useCase, portfolio, orders } = build(order)
      await useCase.execute(reseller, order.id, OrderStatus.CONTACTED)
      expect(portfolio.addCustomerOnOrderHandled).toHaveBeenCalledTimes(1)
      expect(portfolio.addCustomerOnOrderHandled).toHaveBeenCalledWith(
        reseller.id,
        order.customerId
      )
      // a carteira é atualizada ANTES do status (idempotente: retry seguro)
      expect(
        portfolio.addCustomerOnOrderHandled.mock.invocationCallOrder[0]
      ).toBeLessThan(orders.transition.mock.invocationCallOrder[0])
    })

    it('LOST não chama', async () => {
      const order = makeOrder({
        resellerId: reseller.id,
        status: OrderStatus.CONTACTED
      })
      const { useCase, portfolio } = build(order)
      await useCase.execute(reseller, order.id, OrderStatus.LOST)
      expect(portfolio.addCustomerOnOrderHandled).not.toHaveBeenCalled()
    })

    it('admin movendo order de revendedora entra na carteira DA REVENDEDORA dona, não na do admin', async () => {
      const order = makeOrder({ resellerId: other.id })
      const { useCase, portfolio } = build(order)
      await useCase.execute(admin, order.id, OrderStatus.CONTACTED)
      expect(portfolio.addCustomerOnOrderHandled).toHaveBeenCalledWith(
        other.id,
        order.customerId
      )
    })

    it('order da administração não tem carteira: não chama', async () => {
      const order = makeOrder({ resellerId: null })
      const { useCase, portfolio } = build(order)
      await useCase.execute(admin, order.id, OrderStatus.CONTACTED)
      expect(portfolio.addCustomerOnOrderHandled).not.toHaveBeenCalled()
    })

    it('falha na carteira interrompe antes de gravar o status', async () => {
      const order = makeOrder({ resellerId: reseller.id })
      const { useCase, portfolio, orders } = build(order)
      portfolio.addCustomerOnOrderHandled.mockRejectedValue(new Error('boom'))
      await expect(
        useCase.execute(reseller, order.id, OrderStatus.CONTACTED)
      ).rejects.toThrow('boom')
      expect(orders.transition).not.toHaveBeenCalled()
    })
  })
})
