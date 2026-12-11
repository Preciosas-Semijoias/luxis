import { randomUUID, UUID } from 'crypto'
import { ConflictException, BadRequestException } from '@nestjs/common'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { CATALOG_AVAILABLE_STATUSES } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { ShipmentValidations } from '@/modules/shipment/application/services/shipment-products.validator'
import { SaleValidations } from '@/modules/sale/application/services/sale-products.validator'
import { InventoryOwnershipVerifierService } from '@/modules/sale/application/services/inventory-ownership-verify.service'
import { InventoryStock } from '@/shared/infra/persistence/typeorm/inventory/inventory-stock.helper'
import { DeleteBatchUseCase } from '@/modules/batch/application/use-cases/delete-batch.use-case'
import { DeleteProductUseCase } from '@/modules/product/application/use-cases/delete-product.use-case'
import { GetAvailableProductsToSellUseCase } from '@/modules/sale/application/use-cases/get-available-products-to-sell.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UpdateReturnStatusUseCase } from '@/modules/return/application/use-cases/update-return-status.use-case'
import { DecideReturnItemsUseCase } from '@/modules/return/application/use-cases/decide-return-items.use-case'
import { ReturnStatus } from '@/modules/return/domain/enums/return-status.enum'
import { ItemStatus } from '@/shared/domain/item-decision'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { ReturnItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return-item.typeorm.entity'
import { makeWorld } from '../helpers/stock-fixtures'

/**
 * Caracterização: peça em QUARANTINE, AT_SUPPLIER ou LOST nunca conta como
 * estoque/disponível. As consultas SQL (KPIs, catálogo, pedidos) são provadas em
 * test/integration/quality/status-isolation.spec.ts (Postgres real).
 */
const NEW_STATES = [
  ProductStatus.QUARANTINE,
  ProductStatus.AT_SUPPLIER,
  ProductStatus.LOST
] as const

describe('Estados novos da peça: isolamento (unidade)', () => {
  it('o enum tem exatamente os seis estados, em ordem', () => {
    expect(Object.values(ProductStatus)).toEqual([
      'IN_STOCK',
      'ASSIGNED',
      'SOLD',
      'QUARANTINE',
      'AT_SUPPLIER',
      'LOST'
    ])
  })

  it.each(NEW_STATES)(
    'catálogo: %s fora de CATALOG_AVAILABLE_STATUSES',
    (s) => {
      expect(CATALOG_AVAILABLE_STATUSES).not.toContain(s)
      expect(CATALOG_AVAILABLE_STATUSES).toEqual([
        ProductStatus.IN_STOCK,
        ProductStatus.ASSIGNED
      ])
    }
  )

  describe.each(NEW_STATES)('peça %s', (state) => {
    it('romaneio (create-shipment): não pode ser enviada', async () => {
      const world = makeWorld()
      const p = world.addProduct('Q-001', state)
      await expect(
        ShipmentValidations.assertProductsShippable(world.manager as never, [
          p.id
        ])
      ).rejects.toThrow('não está no estoque central')
    })

    it('venda de admin: não é vendável (assertCentralStock)', async () => {
      const world = makeWorld()
      const p = world.addProduct('Q-002', state)
      const repo = {
        findManyByIds: async () => [
          { id: p.id, status: state, serialNumber: { getValue: () => 'Q-002' } }
        ]
      }
      await expect(
        SaleValidations.assertCentralStock(repo as never, [p.id])
      ).rejects.toThrow(ConflictException)
    })

    it('venda de revendedora: não é vendável nem devolvível (assertOwnedAndAssigned)', async () => {
      const world = makeWorld()
      const p = world.addProduct('Q-003', state, world.resellerA)
      await expect(
        InventoryStock.assertOwnedAndAssigned(
          world.manager as never,
          world.resellerA.id,
          [p.id]
        )
      ).rejects.toThrow('não está disponível com a revendedora')
      const verifier = new InventoryOwnershipVerifierService(
        {
          getInventory: async () => ({ hasProduct: () => true })
        } as never,
        {
          findManyByIds: async () => [
            {
              id: p.id,
              status: state,
              serialNumber: { getValue: () => 'Q-003' }
            }
          ]
        } as never
      )
      await expect(
        verifier.verifyOwnership(world.resellerA.id, [p.id], world.resellerA)
      ).rejects.toThrow('não está disponível para venda')
    })

    it('update-return-status (concluir): peça fora de ASSIGNED não volta ao estoque', async () => {
      const world = makeWorld()
      const p = world.addProduct('Q-006', state, world.resellerA)
      const id = randomUUID() as UUID
      world.manager.seed(ReturnTypeOrmEntity, [
        {
          id,
          resellerId: world.resellerA.id,
          productIds: [p.id],
          status: ReturnStatus.APPROVED,
          createdAt: new Date()
        }
      ])
      world.manager.seed(ReturnItemTypeOrmEntity, [
        {
          returnId: id,
          productId: p.id,
          status: ItemStatus.ACCEPTED,
          reason: null,
          decidedBy: null,
          decidedAt: null
        }
      ])
      const useCase = new UpdateReturnStatusUseCase(
        world.dataSource as never,
        new DecideReturnItemsUseCase(world.dataSource as never)
      )
      await expect(
        useCase.execute(id, ReturnStatus.RETURNED, world.admin)
      ).rejects.toThrow('não está disponível com a revendedora')
      expect(world.statusOf(p.id)).toBe(state)
    })

    it('delete-batch: lote com a peça não é excluído', async () => {
      const world = makeWorld()
      const p = world.addProduct('Q-004', state)
      const batchId = randomUUID() as UUID
      world.manager.seed(
        (
          await import(
            '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
          )
        ).BatchTypeOrmEntity,
        [{ id: batchId, supplierId: randomUUID(), arrivalDate: new Date() }]
      )
      const rows = world.manager.rows(
        (
          await import(
            '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
          )
        ).ProductTypeOrmEntity
      )
      rows.find((r) => r.id === p.id)!.batchId = batchId
      await expect(
        new DeleteBatchUseCase(world.dataSource as never).execute(batchId)
      ).rejects.toThrow(BadRequestException)
    })

    it('delete-product: só IN_STOCK é excluída', async () => {
      const repo = {
        findById: async () => ({
          status: state,
          serialNumber: { getValue: () => 'Q-005' }
        }),
        delete: jest.fn()
      }
      await expect(
        new DeleteProductUseCase(repo as never, {} as never).execute(
          randomUUID() as UUID
        )
      ).rejects.toThrow(ConflictException)
      expect(repo.delete).not.toHaveBeenCalled()
    })
  })

  it('get-available-products-to-sell: só consulta IN_STOCK (admin) e ASSIGNED (revendedora)', async () => {
    const productRepo = {
      findByStatus: jest.fn(async () => []),
      findManyByIds: jest.fn(async () => [])
    }
    const inventoryRepo = {
      findByResellerId: jest.fn(async () => ({ products: [randomUUID()] }))
    }
    const useCase = new GetAvailableProductsToSellUseCase(
      productRepo as never,
      inventoryRepo as never,
      {} as never,
      {} as never
    )
    await useCase.execute({ id: randomUUID(), role: Role.ADMIN } as never)
    await useCase.execute({ id: randomUUID(), role: Role.RESELLER } as never)
    expect(productRepo.findByStatus).toHaveBeenCalledTimes(1)
    expect(productRepo.findByStatus).toHaveBeenCalledWith(
      ProductStatus.IN_STOCK
    )
    expect(productRepo.findManyByIds).toHaveBeenCalledWith(expect.anything(), [
      ProductStatus.ASSIGNED
    ])
  })
})
