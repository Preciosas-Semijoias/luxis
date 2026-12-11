import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import { ModelSupplierSpecRepository } from '@/modules/specs/domain/repositories/model-supplier-spec.repository'

@Injectable()
export class DeleteModelSupplierSpecUseCase {
  constructor(
    @Inject('ModelSupplierSpecRepository')
    private readonly repository: ModelSupplierSpecRepository
  ) {}

  async execute(modelId: UUID, supplierId: UUID): Promise<void> {
    await this.repository.remove(modelId, supplierId)
  }
}
