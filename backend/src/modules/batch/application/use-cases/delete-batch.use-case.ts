import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException
} from '@nestjs/common'
import { DataSource, In } from 'typeorm'
import { UUID } from 'crypto'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ShipmentStatus } from '@/modules/shipment/domain/enums/shipment-status.enum'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ShipmentTypeOrmEntity } from '@/shared/infra/persistence/typeorm/shipment/shipment.typeorm.entity'

@Injectable()
export class DeleteBatchUseCase {
  constructor(
    @Inject('DataSource')
    private readonly dataSource: DataSource
  ) {}

  async execute(batchId: UUID): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const batch = await manager.findOne(BatchTypeOrmEntity, {
        where: { id: batchId }
      })
      if (!batch) throw new NotFoundException('Lote não encontrado.')

      const products = await manager.find(ProductTypeOrmEntity, {
        where: { batchId },
        lock: { mode: 'pessimistic_write' }
      })

      const nonDeletable = products.filter(
        (product) => product.status !== ProductStatus.IN_STOCK
      )
      if (nonDeletable.length > 0) {
        throw new BadRequestException(
          `Não é possível excluir o lote: ${nonDeletable.length} peça(s) já saíram do estoque central (ex.: ${tagOf(String(nonDeletable[0].serialNumber))}).`
        )
      }

      // Trava o lote: uma conferência gravada em paralelo (FOR SHARE) espera ou é vista aqui.
      await manager.query(`SELECT 1 FROM batches WHERE id = $1 FOR UPDATE`, [
        batchId
      ])
      const conferred: unknown[] = await manager.query(
        `SELECT 1 FROM batch_item_specs WHERE batch_id = $1 LIMIT 1`,
        [batchId]
      )
      if (conferred.length > 0) {
        throw new ConflictException(
          'Não é possível excluir o lote: este lote tem especificações registradas (combinado copiado ou conferência).'
        )
      }

      const productIds = new Set(products.map((product) => product.id))
      if (productIds.size > 0) {
        const history: unknown[] = await manager.query(
          `SELECT 1 FROM quality_occurrences WHERE product_id = ANY($1::uuid[]) LIMIT 1`,
          [[...productIds]]
        )
        if (history.length > 0) {
          throw new ConflictException(
            'Não é possível excluir o lote: há peça dele com ocorrência de qualidade registrada.'
          )
        }
      }
      const openShipments = await manager.find(ShipmentTypeOrmEntity, {
        where: {
          status: In([ShipmentStatus.PENDING, ShipmentStatus.APPROVED])
        }
      })
      const inShipment = openShipments.some((shipment) =>
        shipment.productIds.some((id) => productIds.has(id))
      )
      if (inShipment) {
        throw new ConflictException(
          'Não é possível excluir o lote: há peças dele em um romaneio em andamento.'
        )
      }

      await manager.delete(ProductTypeOrmEntity, { batchId })
      await manager.delete(BatchTypeOrmEntity, { id: batchId })
    })
  }
}
