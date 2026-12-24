import { randomUUID, UUID } from 'crypto'
import {
  BadRequestException,
  ConflictException,
  ForbiddenException
} from '@nestjs/common'
import { ConfirmSaleUseCase } from '@/modules/sale/application/use-cases/confirm-sale.use-case'
import { UpdateSaleStatusUseCase } from '@/modules/sale/application/use-cases/update-sale-status.use-case'
import { MarkInstallmentPaidUseCase } from '@/modules/sale/application/use-cases/mark-installment-paid.use-case'
import { InventoryOwnershipVerifierService } from '@/modules/sale/application/services/inventory-ownership-verify.service'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { Inventory } from '@/modules/inventory/domain/entities/inventory.entity'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { SaleProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale-product.typeorm.entity'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { makeWorld } from '../helpers/stock-fixtures'

function seedSale(
  world: ReturnType<typeof makeWorld>,
  seller: UserPayload,
  productIds: UUID[],
  overrides: Partial<{
    status: SaleStatus
    numberInstallments: number
  }> = {}
) {
  const id = randomUUID() as UUID
  world.manager.seed(SaleTypeOrmEntity, [
    {
      id,
      customerId: randomUUID(),
      resellerId: seller.id,
      productIds,
      saleDate: '2026-01-10',
      totalAmount: '40.00',
      paymentMethod: PaymentMethod.PIX,
      numberInstallments: overrides.numberInstallments ?? 1,
      installmentsInterval: overrides.numberInstallments ? 30 : 0,
      status: overrides.status ?? SaleStatus.PENDING,
      installmentsPaid: 0,
      installments: undefined
    }
  ])
  world.manager.seed(
    SaleProductTypeOrmEntity,
    productIds.map((productId, position) => ({
      saleId: id,
      productId,
      position
    }))
  )
  return id
}

const saleRow = (world: ReturnType<typeof makeWorld>, id: UUID) =>
  world.manager.rows(SaleTypeOrmEntity).find((row) => row.id === id)!

describe('Confirmar venda (regra 1)', () => {
  it('marca as peças como SOLD e tira do inventário da revendedora', async () => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const p2 = world.addProduct(
      'LT-002',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const keep = world.addProduct(
      'LT-003',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const saleId = seedSale(world, world.resellerA, [p1.id, p2.id])

    await new ConfirmSaleUseCase(world.dataSource as never).execute(
      saleId,
      world.resellerA
    )

    expect(world.statusOf(p1.id)).toBe(ProductStatus.SOLD)
    expect(world.statusOf(p2.id)).toBe(ProductStatus.SOLD)
    expect(world.inventoryIds(world.resellerA)).toEqual([keep.id])
    expect(saleRow(world, saleId).status).toBe(SaleStatus.INSTALLMENTS_PAID)
  })

  it('venda parcelada fica INSTALLMENTS_PENDING', async () => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const saleId = seedSale(world, world.resellerA, [p1.id], {
      numberInstallments: 3
    })

    await new ConfirmSaleUseCase(world.dataSource as never).execute(
      saleId,
      world.resellerA
    )

    expect(saleRow(world, saleId).status).toBe(SaleStatus.INSTALLMENTS_PENDING)
  })

  it('falha com número de série na mensagem se a peça saiu do inventário, sem alterar nada', async () => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    // p2 está ASSIGNED mas no inventário de outra revendedora
    const p2 = world.addProduct(
      'LT-002',
      ProductStatus.ASSIGNED,
      world.resellerB
    )
    const saleId = seedSale(world, world.resellerA, [p1.id, p2.id])

    const run = new ConfirmSaleUseCase(world.dataSource as never).execute(
      saleId,
      world.resellerA
    )

    await expect(run).rejects.toThrow(ConflictException)
    await expect(run).rejects.toThrow(
      'A peça LT-002 não está no estoque desta revendedora.'
    )
    expect(world.statusOf(p1.id)).toBe(ProductStatus.ASSIGNED)
    expect(world.inventoryIds(world.resellerA)).toEqual([p1.id])
    expect(saleRow(world, saleId).status).toBe(SaleStatus.PENDING)
  })

  it('não confirma venda com peça já vendida', async () => {
    const world = makeWorld()
    const p1 = world.addProduct('LT-001', ProductStatus.SOLD, world.resellerA)
    const saleId = seedSale(world, world.resellerA, [p1.id])

    await expect(
      new ConfirmSaleUseCase(world.dataSource as never).execute(
        saleId,
        world.resellerA
      )
    ).rejects.toThrow(ConflictException)
  })

  it('venda de admin sai do estoque central (IN_STOCK) e não mexe em inventário', async () => {
    const world = makeWorld()
    const p1 = world.addProduct('LT-001', ProductStatus.IN_STOCK)
    const saleId = seedSale(world, world.admin, [p1.id])

    await new ConfirmSaleUseCase(world.dataSource as never).execute(
      saleId,
      world.admin
    )

    expect(world.statusOf(p1.id)).toBe(ProductStatus.SOLD)
  })

  it('venda de admin recusa peça que não está no estoque central', async () => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const saleId = seedSale(world, world.admin, [p1.id])

    await expect(
      new ConfirmSaleUseCase(world.dataSource as never).execute(
        saleId,
        world.admin
      )
    ).rejects.toThrow('A peça LT-001 não está mais no estoque central')
  })

  it('revendedora não confirma venda de outra', async () => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const saleId = seedSale(world, world.resellerA, [p1.id])

    await expect(
      new ConfirmSaleUseCase(world.dataSource as never).execute(
        saleId,
        world.resellerB
      )
    ).rejects.toThrow(ForbiddenException)
  })
})

describe('Cancelar/alterar status da venda (regra 2 e 6)', () => {
  const run = (
    world: ReturnType<typeof makeWorld>,
    saleId: UUID,
    status: SaleStatus,
    user: UserPayload
  ) =>
    new UpdateSaleStatusUseCase(world.dataSource as never).execute(
      saleId,
      { status },
      user
    )

  it('cancelar venda confirmada devolve peças a ASSIGNED e ao inventário da dona', async () => {
    const world = makeWorld()
    const p1 = world.addProduct('LT-001', ProductStatus.SOLD)
    const p2 = world.addProduct('LT-002', ProductStatus.SOLD)
    const saleId = seedSale(world, world.resellerA, [p1.id, p2.id], {
      status: SaleStatus.CONFIRMED
    })

    await run(world, saleId, SaleStatus.CANCELLED, world.resellerA)

    expect(world.statusOf(p1.id)).toBe(ProductStatus.ASSIGNED)
    expect(world.statusOf(p2.id)).toBe(ProductStatus.ASSIGNED)
    expect(world.inventoryIds(world.resellerA).sort()).toEqual(
      [p1.id, p2.id].sort()
    )
    expect(saleRow(world, saleId).status).toBe(SaleStatus.CANCELLED)
  })

  it('cancelar venda confirmada de admin devolve peças ao estoque central', async () => {
    const world = makeWorld()
    const p1 = world.addProduct('LT-001', ProductStatus.SOLD)
    const saleId = seedSale(world, world.admin, [p1.id], {
      status: SaleStatus.CONFIRMED
    })

    await run(world, saleId, SaleStatus.CANCELLED, world.admin)

    expect(world.statusOf(p1.id)).toBe(ProductStatus.IN_STOCK)
    expect(world.inventoryIds(world.admin)).toEqual([])
  })

  it('cancelar venda pendente não mexe no estoque', async () => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const saleId = seedSale(world, world.resellerA, [p1.id])

    await run(world, saleId, SaleStatus.CANCELLED, world.resellerA)

    expect(world.statusOf(p1.id)).toBe(ProductStatus.ASSIGNED)
    expect(world.inventoryIds(world.resellerA)).toEqual([p1.id])
    expect(saleRow(world, saleId).status).toBe(SaleStatus.CANCELLED)
  })

  it.each([
    SaleStatus.CONFIRMED,
    SaleStatus.INSTALLMENTS_PAID,
    SaleStatus.INSTALLMENTS_PENDING
  ])('não permite ir de PENDING para %s pelo /status', async (target) => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const saleId = seedSale(world, world.resellerA, [p1.id])

    await expect(run(world, saleId, target, world.resellerA)).rejects.toThrow(
      BadRequestException
    )
    expect(saleRow(world, saleId).status).toBe(SaleStatus.PENDING)
  })

  it('não permite CONFIRMED nem INSTALLMENTS_PAID mesmo para admin', async () => {
    const world = makeWorld()
    const p1 = world.addProduct('LT-001', ProductStatus.SOLD)
    const saleId = seedSale(world, world.resellerA, [p1.id], {
      status: SaleStatus.INSTALLMENTS_PENDING,
      numberInstallments: 2
    })

    await expect(
      run(world, saleId, SaleStatus.INSTALLMENTS_PAID, world.admin)
    ).rejects.toThrow(BadRequestException)
  })

  it('revendedora não altera status de venda de outra (IDOR)', async () => {
    const world = makeWorld()
    const p1 = world.addProduct(
      'LT-001',
      ProductStatus.ASSIGNED,
      world.resellerA
    )
    const saleId = seedSale(world, world.resellerA, [p1.id])

    await expect(
      run(world, saleId, SaleStatus.CANCELLED, world.resellerB)
    ).rejects.toThrow(ForbiddenException)
    expect(saleRow(world, saleId).status).toBe(SaleStatus.PENDING)
  })
})

describe('Pagar parcela (regra 2 e 6)', () => {
  function makeSale(seller: UserPayload, status: SaleStatus, paid = 0): Sale {
    return new Sale(
      randomUUID(),
      randomUUID(),
      seller.id,
      [randomUUID()],
      new Date('2026-01-10'),
      new Currency('100.00'),
      PaymentMethod.PIX,
      new Unit(3),
      status,
      new Unit(30),
      new Unit(paid)
    )
  }

  const build = (sale: Sale) => {
    const saved = jest.fn()
    const repo = {
      updateLocked: jest.fn(
        async (_id: UUID, change: (current: Sale) => Sale) => {
          const next = change(sale)
          saved(next)
          return next
        }
      )
    }
    return {
      saved,
      useCase: new MarkInstallmentPaidUseCase(repo as never)
    }
  }

  it('recusa venda ainda pendente', async () => {
    const reseller = { id: randomUUID() } as UserPayload
    const { useCase, saved } = build(makeSale(reseller, SaleStatus.PENDING))

    await expect(
      useCase.execute(randomUUID(), { installmentNumber: 1 }, {
        ...reseller,
        role: 'RESELLER'
      } as UserPayload)
    ).rejects.toThrow('A venda ainda não foi confirmada')
    expect(saved).not.toHaveBeenCalled()
  })

  it('recusa venda cancelada', async () => {
    const reseller = { id: randomUUID() } as UserPayload
    const { useCase } = build(makeSale(reseller, SaleStatus.CANCELLED))

    await expect(
      useCase.execute(randomUUID(), { installmentNumber: 1 }, {
        ...reseller,
        role: 'RESELLER'
      } as UserPayload)
    ).rejects.toThrow(BadRequestException)
  })

  it('revendedora não paga parcela de venda de outra', async () => {
    const owner = { id: randomUUID() } as UserPayload
    const other = { id: randomUUID(), role: 'RESELLER' } as UserPayload
    const { useCase, saved } = build(
      makeSale(owner, SaleStatus.INSTALLMENTS_PENDING)
    )

    await expect(
      useCase.execute(randomUUID(), { installmentNumber: 1 }, other)
    ).rejects.toThrow(ForbiddenException)
    expect(saved).not.toHaveBeenCalled()
  })

  it('registra o pagamento em venda confirmada', async () => {
    const owner = { id: randomUUID(), role: 'RESELLER' } as UserPayload
    const { useCase, saved } = build(
      makeSale(owner, SaleStatus.INSTALLMENTS_PENDING, 1)
    )

    const sale = await useCase.execute(
      randomUUID(),
      { installmentNumber: 2 },
      owner
    )

    expect(saved).toHaveBeenCalled()
    expect(sale.status).toBe(SaleStatus.INSTALLMENTS_PAID)
  })
})

describe('Verificação de posse da revendedora (regra 1)', () => {
  function build(
    inventoryHas: UUID[],
    products: Array<{ id: UUID; status: ProductStatus; serial: string }>
  ) {
    const inventory = new Inventory(randomUUID(), new Set(inventoryHas))
    const inventoryService = {
      getInventory: jest.fn().mockResolvedValue(inventory)
    }
    const productRepository = {
      findManyByIds: jest.fn().mockResolvedValue(
        products.map((p) => ({
          id: p.id,
          status: p.status,
          serialNumber: { getValue: () => p.serial }
        }))
      )
    }
    return new InventoryOwnershipVerifierService(
      inventoryService as never,
      productRepository as never
    )
  }
  const user = { id: randomUUID() } as UserPayload

  it('aceita peça no inventário e ASSIGNED', async () => {
    const id = randomUUID() as UUID
    const verifier = build(
      [id],
      [{ id, status: ProductStatus.ASSIGNED, serial: 'A-1' }]
    )
    await expect(
      verifier.verifyOwnership(user.id, [id], user)
    ).resolves.toBeUndefined()
  })

  it('recusa peça no inventário mas já SOLD', async () => {
    const id = randomUUID() as UUID
    const verifier = build(
      [id],
      [{ id, status: ProductStatus.SOLD, serial: 'A-1' }]
    )
    await expect(verifier.verifyOwnership(user.id, [id], user)).rejects.toThrow(
      ConflictException
    )
  })

  it('recusa peça fora do inventário citando o número de série', async () => {
    const id = randomUUID() as UUID
    const verifier = build(
      [],
      [{ id, status: ProductStatus.ASSIGNED, serial: 'A-1' }]
    )
    await expect(verifier.verifyOwnership(user.id, [id], user)).rejects.toThrow(
      'A peça A-1 não está no estoque desta revendedora.'
    )
  })

  it('recusa ids repetidos', async () => {
    const id = randomUUID() as UUID
    const verifier = build(
      [id],
      [{ id, status: ProductStatus.ASSIGNED, serial: 'A-1' }]
    )
    await expect(
      verifier.verifyOwnership(user.id, [id, id], user)
    ).rejects.toThrow(BadRequestException)
  })
})
