import { randomUUID, UUID } from 'crypto'
import { CreateSaleAdminStrategy } from '@/modules/sale/application/use-cases/create/strategies/create-sale-admin.strategy'
import { CreateSaleResellerStrategy } from '@/modules/sale/application/use-cases/create/strategies/create-sale-reseller.strategy'
import { UpdateSaleAdminStrategy } from '@/modules/sale/application/use-cases/update/strategies/update-sale-admin.strategy'
import { UpdateSaleResellerStrategy } from '@/modules/sale/application/use-cases/update/strategies/update-sale-reseller.strategy'
import { SalePriceCalculatorService } from '@/modules/sale/application/services/sale-price-calculator.service'
import { SaleResponseMapper } from '@/modules/sale/application/mappers/sale-response.mapper'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const id = () => randomUUID() as UUID

function priceCalculator(prices: Record<string, string>) {
  const productRepository = {
    findManyByIds: jest.fn(async (ids: UUID[]) =>
      ids.map((i) => ({
        id: i,
        salePrice: new Currency(prices[i])
      }))
    )
  }
  return new SalePriceCalculatorService(productRepository as never)
}

describe('calculateTotal com preço aplicado', () => {
  it('calculateTotal usa o preço aplicado quando informado e o salePrice nos demais', async () => {
    const [a, b] = [id(), id()]
    const calc = priceCalculator({ [a]: '100.00', [b]: '50.00' })

    expect((await calc.calculateTotal([a, b])).getValue()).toBe('150.00')
    expect(
      (await calc.calculateTotal([a, b], new Map([[a, '80.00']]))).getValue()
    ).toBe('130.00')
  })
})

const admin = { id: id(), role: Role.ADMIN } as UserPayload
const dto = (productIds: UUID[], extra: object = {}) =>
  ({
    customerId: id(),
    productIds,
    saleDate: new Date('2026-12-01'),
    paymentMethod: PaymentMethod.PIX,
    numberInstallments: 1,
    installmentsInterval: 0,
    ...extra
  }) as never

describe('criação de venda com extras', () => {
  const build = () => {
    const created: Sale[] = []
    const saleRepository = {
      create: jest.fn(async (s: Sale) => {
        created.push(s)
        return s
      })
    }
    return { created, saleRepository }
  }

  it('criar venda com extras grava order_id e applied_price por peça', async () => {
    const [a, b] = [id(), id()]
    const orderId = id()
    const { created, saleRepository } = build()
    const strategy = new CreateSaleAdminStrategy(
      { findManyByIds: jest.fn().mockResolvedValue([]) } as never,
      saleRepository as never,
      priceCalculator({ [a]: '100.00', [b]: '50.00' }),
      {} as never
    )
    jest
      .spyOn(
        jest.requireActual(
          '@/modules/sale/application/services/sale-products.validator'
        ).SaleValidations,
        'assertCentralStock'
      )
      .mockResolvedValue(undefined)
    jest
      .spyOn(
        jest.requireActual(
          '@/modules/sale/application/services/sale-products.validator'
        ).SaleValidations,
        'assertCustomerExists'
      )
      .mockResolvedValue(undefined)

    const sale = await strategy.execute(dto([a, b]), admin, {
      orderId,
      appliedPrices: new Map([[a, '90.00']])
    })

    expect(created).toHaveLength(1)
    expect(sale.orderId).toBe(orderId)
    expect(sale.appliedPrices.get(a)).toBe('90.00')
    expect(sale.appliedPrices.has(b)).toBe(false)
    expect(sale.totalAmount.getValue()).toBe('140.00')
  })

  it('venda sem extras continua igual (applied_price nulo)', async () => {
    const [a, b] = [id(), id()]
    const { saleRepository } = build()
    const strategy = new CreateSaleAdminStrategy(
      {} as never,
      saleRepository as never,
      priceCalculator({ [a]: '100.00', [b]: '50.00' }),
      {} as never
    )

    const sale = await strategy.execute(dto([a, b]), admin)

    expect(sale.orderId).toBeNull()
    expect(sale.appliedPrices.size).toBe(0)
    expect(sale.totalAmount.getValue()).toBe('150.00')
  })

  it('revendedora também grava os extras', async () => {
    const [a] = [id()]
    const orderId = id()
    const { saleRepository } = build()
    const strategy = new CreateSaleResellerStrategy(
      saleRepository as never,
      priceCalculator({ [a]: '100.00' }),
      { verifyOwnership: jest.fn() } as never,
      {} as never,
      {} as never,
      { addCustomerOnSale: jest.fn() } as never
    )
    jest
      .spyOn(
        jest.requireActual(
          '@/modules/sale/application/services/sale-products.validator'
        ).SaleValidations,
        'assertCustomerInPortfolio'
      )
      .mockResolvedValue(undefined)

    const sale = await strategy.execute(
      dto([a]),
      { id: id(), role: Role.RESELLER } as UserPayload,
      { orderId, appliedPrices: new Map([[a, '70.00']]) }
    )

    expect(sale.orderId).toBe(orderId)
    expect(sale.totalAmount.getValue()).toBe('70.00')
  })
})

describe('venda da revendedora com falha pós-commit na carteira', () => {
  it('falha do addCustomerOnSale depois do commit não derruba a venda já gravada', async () => {
    const [a] = [id()]
    const saleRepository = { create: jest.fn(async (s: Sale) => s) }
    const strategy = new CreateSaleResellerStrategy(
      saleRepository as never,
      priceCalculator({ [a]: '100.00' }),
      { verifyOwnership: jest.fn() } as never,
      {} as never,
      {} as never,
      {
        addCustomerOnSale: jest.fn().mockRejectedValue(new Error('conexão'))
      } as never
    )
    jest
      .spyOn(
        jest.requireActual(
          '@/modules/sale/application/services/sale-products.validator'
        ).SaleValidations,
        'assertCustomerInPortfolio'
      )
      .mockResolvedValue(undefined)

    const sale = await strategy.execute(dto([a]), {
      id: id(),
      role: Role.RESELLER
    } as UserPayload)

    expect(saleRepository.create).toHaveBeenCalledTimes(1)
    expect(sale.totalAmount.getValue()).toBe('100.00')
  })
})

describe('edição de venda que veio de um pedido', () => {
  const [a, b, c] = [id(), id(), id()]
  const prices = { [a]: '100.00', [b]: '50.00', [c]: '30.00' }
  const orderId = id()

  const makeSale = (resellerId: UUID, installments = 1) =>
    new Sale(
      id(),
      id(),
      resellerId,
      [a, b],
      new Date('2026-12-01'),
      new Currency('130.00'),
      PaymentMethod.PIX,
      new Unit(installments),
      SaleStatus.PENDING,
      new Unit(installments > 1 ? 30 : 0),
      new Unit(0),
      undefined,
      orderId,
      new Map([[a, '80.00']])
    )

  const buildAdmin = (sale: Sale) => {
    const saleRepository = {
      findById: jest.fn().mockResolvedValue(sale),
      updateLocked: jest.fn(
        async (_id: UUID, change: (current: Sale) => Sale) => change(sale)
      )
    }
    const strategy = new UpdateSaleAdminStrategy(
      { findManyByIds: jest.fn().mockResolvedValue([]) } as never,
      saleRepository as never,
      priceCalculator(prices),
      {
        findById: jest.fn().mockResolvedValue({ role: Role.ADMIN })
      } as never,
      { verifyOwnership: jest.fn() } as never
    )
    return strategy
  }

  beforeEach(() => {
    jest
      .spyOn(
        jest.requireActual(
          '@/modules/sale/application/services/sale-products.validator'
        ).SaleValidations,
        'assertCentralStock'
      )
      .mockResolvedValue(undefined)
  })

  it('atualizar uma venda com preço aplicado (trocar parcelas) preserva o preço aplicado e o total', async () => {
    const sale = makeSale(admin.id)
    const updated = await buildAdmin(sale).execute(
      sale.id,
      { productIds: [a, b] } as never,
      admin
    )

    expect(updated.totalAmount.getValue()).toBe('130.00')
    expect(updated.appliedPrices.get(a)).toBe('80.00')
    expect(updated.orderId).toBe(orderId)
  })

  it('trocar uma peça mantém o aplicado das que ficam e usa salePrice na nova', async () => {
    const sale = makeSale(admin.id)
    const updated = await buildAdmin(sale).execute(
      sale.id,
      { productIds: [a, c] } as never,
      admin
    )

    expect(updated.totalAmount.getValue()).toBe('110.00')
    expect(updated.appliedPrices.get(a)).toBe('80.00')
    expect(updated.appliedPrices.has(c)).toBe(false)
  })

  it('remover a peça com preço aplicado descarta o preço aplicado', async () => {
    const sale = makeSale(admin.id)
    const updated = await buildAdmin(sale).execute(
      sale.id,
      { productIds: [b, c] } as never,
      admin
    )

    expect(updated.totalAmount.getValue()).toBe('80.00')
    expect(updated.appliedPrices.size).toBe(0)
  })

  it('a estratégia da revendedora também preserva o aplicado', async () => {
    const reseller = { id: id(), role: Role.RESELLER } as UserPayload
    const sale = makeSale(reseller.id)
    const saleRepository = {
      findById: jest.fn().mockResolvedValue(sale),
      updateLocked: jest.fn(
        async (_id: UUID, change: (current: Sale) => Sale) => change(sale)
      )
    }
    const strategy = new UpdateSaleResellerStrategy(
      saleRepository as never,
      priceCalculator(prices),
      { verifyOwnership: jest.fn() } as never
    )

    const updated = await strategy.execute(
      sale.id,
      { productIds: [a, c] } as never,
      reseller
    )

    expect(updated.totalAmount.getValue()).toBe('110.00')
    expect(updated.appliedPrices.get(a)).toBe('80.00')
    expect(updated.orderId).toBe(orderId)
  })
})

describe('GetSaleProductDto', () => {
  const product = {
    id: id(),
    modelId: id(),
    serialNumber: { getValue: () => 'SN1' },
    salePrice: { getValue: () => '100.00' }
  }
  const model = { categoryId: id(), name: { getValue: () => 'Anel' } }
  const category = { name: { getValue: () => 'Anéis' } }

  it('GetSaleProductDto expõe appliedPrice', () => {
    const withApplied = SaleResponseMapper.toProductDto(
      product as never,
      model as never,
      category as never,
      '80.00'
    )
    expect(withApplied.appliedPrice).toBe('80.00')
    expect(withApplied.salePrice).toBe('100.00')

    const without = SaleResponseMapper.toProductDto(
      product as never,
      model as never,
      category as never
    )
    expect(without.appliedPrice).toBeNull()
  })
})
