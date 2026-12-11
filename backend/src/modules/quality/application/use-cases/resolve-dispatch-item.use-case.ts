import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import {
  ResolveDispatchItemDto,
  SupplierDispatchItemDto
} from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { SupplierDispatchRepository } from '@/modules/quality/domain/repositories/supplier-dispatch.repository'
import { normalizeResolution } from '@/modules/quality/domain/services/resolution-rules'

@Injectable()
export class ResolveDispatchItemUseCase {
  constructor(
    @Inject('SupplierDispatchRepository')
    private readonly repository: SupplierDispatchRepository,
    private readonly reader: SupplierDispatchReader
  ) {}

  async execute(
    itemId: UUID,
    dto: ResolveDispatchItemDto
  ): Promise<SupplierDispatchItemDto> {
    // Valida o que não depende da peça; o teto do reembolso (unit_cost) é
    // conferido pelo repositório com a peça travada.
    const resolution = normalizeResolution(dto)
    await this.repository.resolveItem(itemId, resolution)
    return await this.reader.item(itemId)
  }
}
