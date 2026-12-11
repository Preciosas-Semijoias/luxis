import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import {
  BatchItemSpecDto,
  UpsertBatchItemSpecDto
} from '@/modules/specs/application/dto/batch-item-spec.dto'
import { toBatchItemSpecDto } from '@/modules/specs/application/use-cases/batch-item-spec.mapper'
import { BatchItemSpecRepository } from '@/modules/specs/domain/repositories/batch-item-spec.repository'
import { assertSpecValues } from '@/modules/specs/domain/services/assert-spec-values'

@Injectable()
export class UpsertBatchItemSpecUseCase {
  constructor(
    @Inject('BatchItemSpecRepository')
    private readonly repository: BatchItemSpecRepository
  ) {}

  async execute(
    batchId: UUID,
    modelId: UUID,
    dto: UpsertBatchItemSpecDto
  ): Promise<BatchItemSpecDto> {
    assertSpecValues(dto)
    const row = await this.repository.upsertItem(batchId, modelId, dto)
    return toBatchItemSpecDto(row)
  }
}
