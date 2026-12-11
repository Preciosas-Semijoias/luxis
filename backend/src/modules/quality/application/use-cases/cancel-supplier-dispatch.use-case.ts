import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { SupplierDispatchDetailDto } from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { SupplierDispatchRepository } from '@/modules/quality/domain/repositories/supplier-dispatch.repository'

/** Cancela remessa OPEN: itens saem, ocorrências e peças ficam como estavam. */
@Injectable()
export class CancelSupplierDispatchUseCase {
  constructor(
    @Inject('SupplierDispatchRepository')
    private readonly repository: SupplierDispatchRepository,
    private readonly reader: SupplierDispatchReader
  ) {}

  async execute(id: UUID): Promise<SupplierDispatchDetailDto> {
    await this.repository.cancel(id)
    return await this.reader.detail(id)
  }
}
