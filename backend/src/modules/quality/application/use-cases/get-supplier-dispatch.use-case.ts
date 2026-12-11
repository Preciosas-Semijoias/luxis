import { Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { SupplierDispatchDetailDto } from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'

@Injectable()
export class GetSupplierDispatchUseCase {
  constructor(private readonly reader: SupplierDispatchReader) {}

  async execute(id: UUID): Promise<SupplierDispatchDetailDto> {
    return await this.reader.detail(id)
  }
}
