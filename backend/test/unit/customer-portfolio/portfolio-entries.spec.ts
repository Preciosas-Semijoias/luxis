import { randomUUID, UUID } from 'crypto'
import { CreateSaleResellerStrategy } from '@/modules/sale/application/use-cases/create/strategies/create-sale-reseller.strategy'
import { CustomerCreatedEvent } from '@/modules/customer/domain/events/customer-created.event'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { buildPortfolioWorld, makeCustomer } from './portfolio-fakes'

describe('Carteira: entradas (venda e order atendido)', () => {
  const reseller = makeUser(Role.RESELLER)

  it('cadastro manual entra na carteira (cria a carteira se não existir)', async () => {
    const w = buildPortfolioWorld()
    const c = makeCustomer('Manual')
    w.portfolios.give(reseller.id)
    await w.dispatcher.dispatch(
      new CustomerCreatedEvent(c.id, reseller.id, reseller)
    )
    expect(w.portfolios.idsOf(reseller.id)).toEqual([c.id])
  })

  describe('(f) venda', () => {
    it('addCustomerOnSale adiciona uma única vez (idempotente, sem regravar)', async () => {
      const w = buildPortfolioWorld()
      const c = makeCustomer('Compradora')
      w.portfolios.give(reseller.id)

      await w.service.addCustomerOnSale(reseller.id, c.id)
      const gravacoes = w.portfolios.saves
      await w.service.addCustomerOnSale(reseller.id, c.id)
      await w.service.addCustomerOnSale(reseller.id, c.id)

      expect(w.portfolios.idsOf(reseller.id)).toEqual([c.id])
      expect(w.portfolios.saves).toBe(gravacoes)
    })

    it('cria a carteira da vendedora quando ela ainda não tem', async () => {
      const w = buildPortfolioWorld()
      const c = makeCustomer('Compradora')
      await w.service.addCustomerOnSale(reseller.id, c.id)
      expect(w.portfolios.idsOf(reseller.id)).toEqual([c.id])
    })

    it('não mexe na carteira de outra vendedora', async () => {
      const w = buildPortfolioWorld()
      const outra = makeUser(Role.RESELLER)
      const c = makeCustomer('Compradora')
      w.portfolios.give(outra.id, c)
      await w.service.addCustomerOnSale(reseller.id, c.id)
      expect(w.portfolios.idsOf(outra.id)).toEqual([c.id])
      expect(w.portfolios.idsOf(reseller.id)).toEqual([c.id])
    })

    it('o caso de uso de venda da revendedora aciona o gancho depois de gravar a venda', async () => {
      const order: string[] = []
      const customerId = randomUUID() as UUID
      const portfolioService = {
        addCustomerOnSale: jest.fn(async () => {
          order.push('carteira')
        })
      }
      const saleRepository = {
        create: jest.fn(async (sale: unknown) => {
          order.push('venda')
          return sale
        })
      }
      const strategy = new CreateSaleResellerStrategy(
        saleRepository as never,
        { calculateTotal: jest.fn().mockResolvedValue(10) } as never,
        { verifyOwnership: jest.fn() } as never,
        { findById: jest.fn().mockResolvedValue({ id: customerId }) } as never,
        {
          findByResellerId: jest.fn().mockResolvedValue({
            hasCustomer: () => true
          })
        } as never,
        portfolioService as never
      )
      await strategy.execute(
        {
          customerId,
          productIds: [randomUUID() as UUID],
          saleDate: new Date(),
          paymentMethod: 'PIX',
          numberInstallments: 1,
          installmentsInterval: 30
        } as never,
        reseller
      )
      expect(portfolioService.addCustomerOnSale).toHaveBeenCalledWith(
        reseller.id,
        customerId
      )
      expect(order).toEqual(['venda', 'carteira'])
    })
  })

  describe('order atendido (gancho para a 2.8)', () => {
    it('addCustomerOnOrderHandled entra na carteira, idempotente', async () => {
      const w = buildPortfolioWorld()
      const c = makeCustomer('Order')
      w.portfolios.give(reseller.id)
      await w.service.addCustomerOnOrderHandled(reseller.id, c.id)
      const gravacoes = w.portfolios.saves
      await w.service.addCustomerOnOrderHandled(reseller.id, c.id)
      expect(w.portfolios.idsOf(reseller.id)).toEqual([c.id])
      expect(w.portfolios.saves).toBe(gravacoes)
    })

    it('cria a carteira quando a revendedora ainda não tem', async () => {
      const w = buildPortfolioWorld()
      const c = makeCustomer('Order')
      await w.service.addCustomerOnOrderHandled(reseller.id, c.id)
      expect(w.portfolios.idsOf(reseller.id)).toEqual([c.id])
    })

    it('a cliente fica visível para a revendedora que atendeu e só para ela', async () => {
      const w = buildPortfolioWorld()
      const outra = makeUser(Role.RESELLER)
      const c = makeCustomer('Order')
      w.portfolios.give(outra.id)
      await w.service.addCustomerOnOrderHandled(reseller.id, c.id)
      expect(w.portfolios.idsOf(outra.id)).toEqual([])
      expect(await w.service.countPortfoliosWithCustomer(c.id)).toBe(1)
    })
  })
})
