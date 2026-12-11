import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { BatchItemSpecDto } from '@/modules/specs/application/dto/batch-item-spec.dto'
import { toBatchItemSpecDto } from '@/modules/specs/application/use-cases/batch-item-spec.mapper'
import { BatchItemSpecRepository } from '@/modules/specs/domain/repositories/batch-item-spec.repository'

@Injectable()
export class GetBatchItemSpecsUseCase {
  constructor(
    @Inject('BatchItemSpecRepository')
    private readonly repository: BatchItemSpecRepository
  ) {}

  async execute(batchId: UUID): Promise<BatchItemSpecDto[]> {
    const rows = await this.repository.listItems(batchId)
    return rows.map(toBatchItemSpecDto)
  }
}
