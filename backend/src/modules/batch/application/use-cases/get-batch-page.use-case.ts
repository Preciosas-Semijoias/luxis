import { Inject, Injectable } from '@nestjs/common'
import { BatchPageQueryDto } from '@/modules/batch/application/dtos/batch-page-query.dto'
import { BatchPageResponseDto } from '@/modules/batch/application/dtos/batch-page-response.dto'
import { BatchEnricher } from '@/modules/batch/application/services/batch-enricher.service'
import { BatchRepository } from '@/modules/batch/domain/repositories/batch.repository'

@Injectable()
export class GetBatchPageUseCase {
  constructor(
    @Inject('BatchRepository')
    private readonly repository: BatchRepository,
    private readonly enricher: BatchEnricher
  ) {}

  async execute(query: BatchPageQueryDto): Promise<BatchPageResponseDto> {
    const page = await this.repository.findPage(query)
    return {
      items: await this.enricher.enrich(page.items),
      total: page.total,
      page: query.page ?? 1,
      limit: query.limit ?? 50
    }
  }
}
