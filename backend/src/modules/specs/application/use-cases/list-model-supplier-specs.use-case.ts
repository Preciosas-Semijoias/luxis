import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { ModelSupplierSpecDto } from '@/modules/specs/application/dto/model-supplier-spec.dto'
import { ModelSupplierSpecRepository } from '@/modules/specs/domain/repositories/model-supplier-spec.repository'

@Injectable()
export class ListModelSupplierSpecsUseCase {
  constructor(
    @Inject('ModelSupplierSpecRepository')
    private readonly repository: ModelSupplierSpecRepository
  ) {}

  async execute(modelId: UUID): Promise<ModelSupplierSpecDto[]> {
    return await this.repository.list(modelId)
  }
}
