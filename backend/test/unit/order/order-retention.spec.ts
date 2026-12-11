import {
  ORDER_EXPIRE_AFTER_DAYS,
  ORDER_RETENTION_MONTHS,
  OrderRetentionService
} from '@/modules/order/application/services/order-retention.service'

describe('OrderRetentionService (expiração e retenção)', () => {
  const build = (enabled = true) => {
    const orders = {
      deleteOlderThan: jest.fn().mockResolvedValue(3),
      expireStale: jest.fn().mockResolvedValue(2)
    }
    const config = { isOrderRetentionEnabled: () => enabled }
    return {
      orders,
      service: new OrderRetentionService(orders as never, config as never)
    }
  }

  it('prazos: 14 dias para expirar e 24 meses para apagar', () => {
    expect(ORDER_EXPIRE_AFTER_DAYS).toBe(14)
    expect(ORDER_RETENTION_MONTHS).toBe(24)
  })

  it('runOnce expira NEW com mais de 14 dias e apaga com mais de 24 meses', async () => {
    const { service, orders } = build()
    const now = new Date('2026-12-05T12:00:00')
    await expect(service.runOnce(now)).resolves.toEqual({
      expired: 2,
      deleted: 3
    })
    expect(orders.expireStale).toHaveBeenCalledWith(
      new Date('2026-11-21T12:00:00'),
      now
    )
    expect(orders.deleteOlderThan).toHaveBeenCalledWith(
      new Date('2024-12-05T12:00:00')
    )
  })

  it('apaga antes de expirar (o que já venceu a retenção não precisa expirar)', async () => {
    const { service, orders } = build()
    await service.runOnce(new Date())
    expect(orders.deleteOlderThan.mock.invocationCallOrder[0]).toBeLessThan(
      orders.expireStale.mock.invocationCallOrder[0]
    )
  })

  describe('agendamento', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it('desligada (config false): nada é agendado', async () => {
      const { service, orders } = build(false)
      service.onModuleInit()
      await jest.advanceTimersByTimeAsync(3 * 86_400_000)
      expect(orders.expireStale).not.toHaveBeenCalled()
      expect(orders.deleteOlderThan).not.toHaveBeenCalled()
      service.onModuleDestroy()
    })

    it('ligada: primeira execução 1 min depois de subir e depois diariamente', async () => {
      const { service, orders } = build(true)
      service.onModuleInit()
      expect(orders.expireStale).not.toHaveBeenCalled()
      await jest.advanceTimersByTimeAsync(61_000)
      expect(orders.expireStale).toHaveBeenCalledTimes(1)
      await jest.advanceTimersByTimeAsync(86_400_000)
      expect(orders.expireStale).toHaveBeenCalledTimes(2)
      service.onModuleDestroy()
      await jest.advanceTimersByTimeAsync(2 * 86_400_000)
      expect(orders.expireStale).toHaveBeenCalledTimes(2)
    })

    it('falha na execução não derruba o processo', async () => {
      const { service, orders } = build(true)
      orders.deleteOlderThan.mockRejectedValue(new Error('banco fora'))
      service.onModuleInit()
      await expect(jest.advanceTimersByTimeAsync(61_000)).resolves.not.toThrow()
      service.onModuleDestroy()
    })
  })
})
