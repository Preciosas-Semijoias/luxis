import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import {
  ModelSupplierSpecDto,
  UpsertModelSupplierSpecDto
} from '@/modules/specs/application/dto/model-supplier-spec.dto'
import { ModelSupplierSpecRepository } from '@/modules/specs/domain/repositories/model-supplier-spec.repository'
import { assertSpecValues } from '@/modules/specs/domain/services/assert-spec-values'

@Injectable()
export class UpsertModelSupplierSpecUseCase {
  constructor(
    @Inject('ModelSupplierSpecRepository')
    private readonly repository: ModelSupplierSpecRepository
  ) {}

  async execute(
    modelId: UUID,
    supplierId: UUID,
    dto: UpsertModelSupplierSpecDto
  ): Promise<ModelSupplierSpecDto> {
    assertSpecValues(dto)
    return await this.repository.upsert(modelId, supplierId, dto)
  }
}
