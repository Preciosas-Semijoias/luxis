import {
  Inject,
  Injectable,
  UnprocessableEntityException
} from '@nestjs/common'
import { UUID } from 'crypto'
import {
  AddOccurrencesToDispatchDto,
  SupplierDispatchDetailDto
} from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { SupplierDispatchRepository } from '@/modules/quality/domain/repositories/supplier-dispatch.repository'

@Injectable()
export class AddOccurrencesToDispatchUseCase {
  constructor(
    @Inject('SupplierDispatchRepository')
    private readonly repository: SupplierDispatchRepository,
    private readonly reader: SupplierDispatchReader
  ) {}

  async execute(
    dispatchId: UUID,
    dto: AddOccurrencesToDispatchDto
  ): Promise<SupplierDispatchDetailDto> {
    if (!dto.occurrenceIds?.length) {
      throw new UnprocessableEntityException('Informe ao menos uma ocorrência')
    }
    await this.repository.addOccurrences(dispatchId, dto.occurrenceIds)
    return await this.reader.detail(dispatchId)
  }
}
