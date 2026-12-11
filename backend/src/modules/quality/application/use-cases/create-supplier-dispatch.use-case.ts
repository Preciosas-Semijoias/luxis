import { Inject, Injectable } from '@nestjs/common'
import { randomUUID, UUID } from 'crypto'
import {
  CreateSupplierDispatchDto,
  SupplierDispatchDetailDto
} from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'
import { SupplierDispatchRepository } from '@/modules/quality/domain/repositories/supplier-dispatch.repository'

@Injectable()
export class CreateSupplierDispatchUseCase {
  constructor(
    @Inject('SupplierDispatchRepository')
    private readonly repository: SupplierDispatchRepository,
    private readonly reader: SupplierDispatchReader
  ) {}

  async execute(
    dto: CreateSupplierDispatchDto,
    userId: UUID
  ): Promise<SupplierDispatchDetailDto> {
    const id = randomUUID() as UUID
    await this.repository.create({
      id,
      supplierId: dto.supplierId,
      notes: dto.notes?.trim() || null,
      createdBy: userId,
      occurrenceIds: dto.occurrenceIds
    })
    return await this.reader.detail(id)
  }
}
