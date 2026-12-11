import { Injectable } from '@nestjs/common'
import {
  SupplierDispatchDto,
  SupplierDispatchQueryDto
} from '@/modules/quality/application/dtos/supplier-dispatch.dto'
import { SupplierDispatchReader } from '@/modules/quality/application/use-cases/supplier-dispatch.reader'

@Injectable()
export class ListSupplierDispatchesUseCase {
  constructor(private readonly reader: SupplierDispatchReader) {}

  async execute(
    query: SupplierDispatchQueryDto
  ): Promise<SupplierDispatchDto[]> {
    return await this.reader.list(query)
  }
}
