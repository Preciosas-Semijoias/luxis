import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { SupplierDispatchDetailDto } from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { SupplierDispatchRepository } from '@/modules/quality/domain/repositories/supplier-dispatch.repository'

/** Tira uma ocorrência de remessa OPEN (montada por engano); ela segue OPEN/QUARANTINE. */
@Injectable()
export class RemoveOccurrenceFromDispatchUseCase {
  constructor(
    @Inject('SupplierDispatchRepository')
    private readonly repository: SupplierDispatchRepository,
    private readonly reader: SupplierDispatchReader
  ) {}

  async execute(
    dispatchId: UUID,
    occurrenceId: UUID
  ): Promise<SupplierDispatchDetailDto> {
    await this.repository.removeOccurrence(dispatchId, occurrenceId)
    return await this.reader.detail(dispatchId)
  }
}
