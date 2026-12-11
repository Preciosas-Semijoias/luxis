import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { QualityOccurrenceRepository } from '@/modules/quality/domain/repositories/quality-occurrence.repository'

@Injectable()
export class CancelQualityOccurrenceUseCase {
  constructor(
    @Inject('QualityOccurrenceRepository')
    private readonly repository: QualityOccurrenceRepository
  ) {}

  async execute(id: UUID): Promise<void> {
    await this.repository.cancel(id)
  }
}
