import { Inject, Injectable } from '@nestjs/common'
import {
  QualityOccurrenceDto,
  QualityOccurrenceQueryDto
} from '@/modules/quality/application/dtos/quality-occurrence.dto'
import { toOccurrenceDto } from '@/modules/quality/application/use-cases/quality-occurrence.mapper'
import { QualityOccurrenceRepository } from '@/modules/quality/domain/repositories/quality-occurrence.repository'

@Injectable()
export class ListQualityOccurrencesUseCase {
  constructor(
    @Inject('QualityOccurrenceRepository')
    private readonly repository: QualityOccurrenceRepository
  ) {}

  async execute(
    query: QualityOccurrenceQueryDto
  ): Promise<QualityOccurrenceDto[]> {
    const rows = await this.repository.list({
      status: query.status,
      supplierId: query.supplierId
    })
    return rows.map(toOccurrenceDto)
  }
}
