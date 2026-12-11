import {
  Inject,
  Injectable,
  InternalServerErrorException
} from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import {
  OpenQualityOccurrenceDto,
  QualityOccurrenceDto
} from '@/modules/quality/application/dtos/quality-occurrence.dto'
import { toOccurrenceDto } from '@/modules/quality/application/use-cases/quality-occurrence.mapper'
import { QualityOccurrenceRepository } from '@/modules/quality/domain/repositories/quality-occurrence.repository'

@Injectable()
export class OpenQualityOccurrenceUseCase {
  constructor(
    @Inject('QualityOccurrenceRepository')
    private readonly repository: QualityOccurrenceRepository
  ) {}

  async execute(
    dto: OpenQualityOccurrenceDto,
    userId: UUID
  ): Promise<QualityOccurrenceDto> {
    const id = randomUUID() as UUID
    await this.repository.open({
      id,
      productId: dto.productId,
      reason: dto.reason,
      reasonNote: dto.reasonNote?.trim() || null,
      origin: dto.origin,
      returnId: dto.returnId ?? null,
      openedBy: userId
    })
    const [row] = await this.repository.list({ id })
    if (!row) {
      throw new InternalServerErrorException(
        'Ocorrência criada, mas não encontrada na leitura'
      )
    }
    return toOccurrenceDto(row)
  }
}
