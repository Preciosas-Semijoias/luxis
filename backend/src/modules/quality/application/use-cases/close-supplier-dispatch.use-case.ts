import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { SupplierDispatchDetailDto } from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { SupplierDispatchRepository } from '@/modules/quality/domain/repositories/supplier-dispatch.repository'

/** Fecha a remessa; o que ficou sem desfecho segue pendente no fornecedor. */
@Injectable()
export class CloseSupplierDispatchUseCase {
  constructor(
    @Inject('SupplierDispatchRepository')
    private readonly repository: SupplierDispatchRepository,
    private readonly reader: SupplierDispatchReader
  ) {}

  async execute(id: UUID): Promise<SupplierDispatchDetailDto> {
    await this.repository.close(id)
    return await this.reader.detail(id)
  }
}
