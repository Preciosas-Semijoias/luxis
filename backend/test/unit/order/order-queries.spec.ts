import { randomUUID } from 'crypto'
import { NotFoundException } from '@nestjs/common'
import { GetOrderPageUseCase } from '@/modules/order/application/use-cases/get-order-page.use-case'
import { GetMyOrdersUseCase } from '@/modules/order/application/use-cases/get-my-orders.use-case'
import { MarkOrderWaOpenedUseCase } from '@/modules/order/application/use-cases/mark-order-wa-opened.use-case'
import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { collectKeys, makeCustomer } from './order-fixtures'

describe('GetMyOrdersUseCase', () => {
  const reseller = makeUser(Role.RESELLER)

  it('consulta só os orders da própria revendedora, com paginação e padrões', async () => {
    const orders = {
      pageForReseller: jest.fn().mockResolvedValue({ items: [], total: 0 })
    }
    const useCase = new GetMyOrdersUseCase(orders as never)
    const res = await useCase.execute(reseller, {})
    expect(orders.pageForReseller).toHaveBeenCalledWith(
      reseller.id,
      1,
      20,
      undefined
    )
    expect(res).toEqual({ items: [], total: 0, page: 1, limit: 20 })
    await useCase.execute(reseller, { page: 3, limit: 5 })
    expect(orders.pageForReseller).toHaveBeenLastCalledWith(
      reseller.id,
      3,
      5,
      undefined
    )
    await useCase.execute(reseller, { status: OrderStatus.CONFIRMED })
    expect(orders.pageForReseller).toHaveBeenLastCalledWith(
      reseller.id,
      1,
      20,
      OrderStatus.CONFIRMED
    )
  })

  it('mostra nome e telefone da cliente, e nunca CPF, e-mail, CEP ou coordenadas', async () => {
    const orders = {
      pageForReseller: jest.fn().mockResolvedValue({
        total: 1,
        items: [
          {
            id: randomUUID(),
            code: 'AB23CD',
            productName: 'Brinco Lua, Anel Sol',
            itemCount: 2,
            itemsSummary: '2x Brinco Lua, 1x Anel Sol',
            total: '45.50',
            status: OrderStatus.NEW,
            createdAt: new Date('2026-12-05T10:00:00'),
            customerName: 'Maria Teste',
            customerPhone: '11987654321'
          }
        ]
      })
    }
    const res = await new GetMyOrdersUseCase(orders as never).execute(
      reseller,
      {}
    )
    const json = JSON.parse(JSON.stringify(res))
    expect(json.items[0].customer).toEqual({
      name: 'Maria Teste',
      phone: '11987654321'
    })
    // a lista traz itemCount, itemsSummary e total
    expect(json.items[0]).toMatchObject({
      itemCount: 2,
      itemsSummary: '2x Brinco Lua, 1x Anel Sol',
      total: '45.50'
    })
    const keys = collectKeys(json)
    for (const proibida of [
      'cpf',
      'cpfMask',
      'cpfHash',
      'cpfCipher',
      'email',
      'cep',
      'lat',
      'lng',
      'distanceKm',
      'assignedBy',
      'resellerId'
    ]) {
      expect(keys.has(proibida)).toBe(false)
    }
  })
})

describe('GetOrderPageUseCase (admin)', () => {
  it('repassa filtros e devolve cliente com cpfMask e e-mail, atribuição e distância; sem cifra/hash/coordenadas', async () => {
    const resellerId = randomUUID()
    const row = {
      id: randomUUID(),
      code: 'AB23CD',
      productName: 'Brinco Lua',
      itemCount: 1,
      itemsSummary: '1x Brinco Lua',
      total: '10.00',
      status: OrderStatus.CONTACTED,
      assignedTo: 'RESELLER' as const,
      assignedBy: OrderAssignedBy.NEAREST,
      distanceKm: 12.4,
      resellerId,
      resellerName: 'Rev Teste',
      createdAt: new Date('2026-12-05T10:00:00'),
      contactedAt: new Date('2026-12-05T11:00:00'),
      waOpenedAt: null,
      customerId: randomUUID(),
      customerName: 'Maria Teste',
      customerEmail: 'maria@example.com',
      customerCpfMask: '***.***.***-25'
    }
    const orders = {
      pageForAdmin: jest.fn().mockResolvedValue({ items: [row], total: 1 })
    }
    const start = new Date('2026-12-01T00:00:00')
    const res = await new GetOrderPageUseCase(orders as never).execute({
      status: OrderStatus.CONTACTED,
      resellerId,
      start,
      page: 2,
      limit: 10
    })
    expect(orders.pageForAdmin).toHaveBeenCalledWith({
      status: OrderStatus.CONTACTED,
      resellerId,
      start,
      end: undefined,
      search: undefined,
      sort: undefined,
      page: 2,
      limit: 10
    })
    expect(res.page).toBe(2)
    expect(res.limit).toBe(10)
    expect(res.items[0].assignedBy).toBe('NEAREST')
    expect(res.items[0].distanceKm).toBe(12.4)
    expect(res.items[0]).toMatchObject({
      itemCount: 1,
      itemsSummary: '1x Brinco Lua',
      total: '10.00'
    })
    expect(res.items[0].customer).toEqual({
      id: row.customerId,
      name: 'Maria Teste',
      email: 'maria@example.com',
      cpfMask: '***.***.***-25'
    })
    const keys = collectKeys(JSON.parse(JSON.stringify(res)))
    for (const proibida of [
      'cpfHash',
      'cpfCipher',
      'cpf_hash',
      'cpf_cipher',
      'cep',
      'lat',
      'lng',
      'phone',
      'cognitoSub'
    ]) {
      expect(keys.has(proibida)).toBe(false)
    }
  })
})

describe('GetOrderPageUseCase: busca e ordenação', () => {
  it('repassa search e sort ao repositório', async () => {
    const orders = {
      pageForAdmin: jest.fn().mockResolvedValue({ items: [], total: 0 })
    }
    await new GetOrderPageUseCase(orders as never).execute({
      search: 'brinco',
      sort: 'status'
    })
    expect(orders.pageForAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'brinco', sort: 'status' })
    )
  })

  it('distância nula (administração) sai como null', async () => {
    const orders = {
      pageForAdmin: jest.fn().mockResolvedValue({
        total: 1,
        items: [
          {
            id: randomUUID(),
            code: 'AB23CD',
            productName: 'Brinco Lua',
            status: OrderStatus.NEW,
            assignedTo: 'ADMIN',
            assignedBy: OrderAssignedBy.FALLBACK_ADMIN,
            distanceKm: null,
            resellerId: null,
            resellerName: null,
            createdAt: new Date(),
            contactedAt: null,
            waOpenedAt: null,
            customerId: randomUUID(),
            customerName: 'Maria',
            customerEmail: null,
            customerCpfMask: null
          }
        ]
      })
    }
    const res = await new GetOrderPageUseCase(orders as never).execute({})
    expect(res.items[0].assignedBy).toBe('FALLBACK_ADMIN')
    expect(res.items[0].distanceKm).toBeNull()
  })
})

describe('MarkOrderWaOpenedUseCase', () => {
  const principal = { sub: 'sub-1' }
  const build = (found: boolean, customer = makeCustomer()) => {
    const customers = {
      findByCognitoSub: jest.fn().mockResolvedValue(customer)
    }
    const orders = { markWaOpened: jest.fn().mockResolvedValue(found) }
    return {
      customer,
      orders,
      useCase: new MarkOrderWaOpenedUseCase(customers as never, orders as never)
    }
  }

  it('marca para a cliente dona (código normalizado em maiúsculas)', async () => {
    const { useCase, orders, customer } = build(true)
    await useCase.execute(principal, ' ab23cd ')
    expect(orders.markWaOpened).toHaveBeenCalledWith(
      'AB23CD',
      customer.id,
      expect.any(Date)
    )
  })

  it('order de outra cliente ou inexistente: 404 igual', async () => {
    const { useCase } = build(false)
    await expect(useCase.execute(principal, 'AB23CD')).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  it('código malformado: 404 sem consultar o banco', async () => {
    const { useCase, orders } = build(true)
    for (const ruim of ['', 'abc', 'AB23C0', 'AB23CDE', "AB'--23"]) {
      await expect(useCase.execute(principal, ruim)).rejects.toBeInstanceOf(
        NotFoundException
      )
    }
    expect(orders.markWaOpened).not.toHaveBeenCalled()
  })

  it('cliente sem perfil criado: 404', async () => {
    const customers = { findByCognitoSub: jest.fn().mockResolvedValue(null) }
    const orders = { markWaOpened: jest.fn() }
    const useCase = new MarkOrderWaOpenedUseCase(
      customers as never,
      orders as never
    )
    await expect(useCase.execute(principal, 'AB23CD')).rejects.toBeInstanceOf(
      NotFoundException
    )
    expect(orders.markWaOpened).not.toHaveBeenCalled()
  })
})
