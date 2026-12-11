import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import {
  ItemPieceRow,
  ItemPiecesQueryRepository
} from '@/modules/specs/domain/repositories/item-pieces.repository'
import { findOpenBlockers } from '@/shared/infra/persistence/typeorm/quality/occurrence-open-blockers'
import { NOT_EXCHANGE_BORN } from '@/shared/infra/persistence/typeorm/specs/item-spec-sql'

@Injectable()
export class ItemPiecesTypeOrmQueryRepository
  implements ItemPiecesQueryRepository
{
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async listItemPieces(batchId: UUID, modelId: UUID): Promise<ItemPieceRow[]> {
    const pieces: { id: UUID; serial_number: string }[] =
      await this.dataSource.query(
        `SELECT p.id, p.serial_number
           FROM products p
          WHERE p.batch_id = $1 AND p.model_id = $2 AND ${NOT_EXCHANGE_BORN('p')}
          ORDER BY p.serial_number, p.id`,
        [batchId, modelId]
      )
    const blockers = await findOpenBlockers(
      this.dataSource,
      pieces.map((p) => p.id)
    )
    return pieces.map((p) => ({
      productId: p.id,
      serialNumber: p.serial_number,
      blocker: blockers.get(p.id)?.blocker ?? null
    }))
  }
}
