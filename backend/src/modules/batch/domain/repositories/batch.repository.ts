import { Batch } from '@/modules/batch/domain/entities/batch.entity'
import { BatchPageQueryDto } from '@/modules/batch/application/dtos/batch-page-query.dto'
import { BatchSummaryDto } from '@/modules/batch/application/dtos/batch-summary.dto'
import { UUID } from 'crypto'

export abstract class BatchRepository {
  abstract findAll(): Promise<Batch[]>
  abstract findPage(
    query: BatchPageQueryDto
  ): Promise<{ items: Batch[]; total: number }>
  /** Todos os lotes sem as peças, com totais agregados no banco. */
  abstract findSummaries(): Promise<BatchSummaryDto[]>
  abstract findById(id: UUID): Promise<Batch | null>
  abstract create(batch: Batch): Promise<Batch>
  abstract delete(id: UUID): Promise<void>
}
