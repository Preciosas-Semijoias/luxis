import {
  Inject,
  Injectable,
  InternalServerErrorException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { QualityOccurrenceDto } from '@/modules/quality/application/dtos/quality-occurrence.dto'
import { toOccurrenceDto } from '@/modules/quality/application/use-cases/quality-occurrence.mapper'
import { QualityOccurrenceRepository } from '@/modules/quality/domain/repositories/quality-occurrence.repository'

/** Perda direta, sem remessa: UNRESOLVED_LOSS, peça LOST. */
@Injectable()
export class DiscardQualityOccurrenceUseCase {
  constructor(
    @Inject('QualityOccurrenceRepository')
    private readonly repository: QualityOccurrenceRepository
  ) {}

  async execute(id: UUID): Promise<QualityOccurrenceDto> {
    await this.repository.discard(id)
    const [row] = await this.repository.list({ id })
    if (!row) {
      throw new InternalServerErrorException(
        'Ocorrência não encontrada na leitura'
      )
    }
    return toOccurrenceDto(row)
  }
}
