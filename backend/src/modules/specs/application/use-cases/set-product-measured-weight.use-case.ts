import {
  Inject,
  Injectable,
  UnprocessableEntityException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { BatchItemSpecRepository } from '@/modules/specs/domain/repositories/batch-item-spec.repository'
import { assertWeightG } from '@/modules/specs/domain/services/assert-spec-values'

@Injectable()
export class SetProductMeasuredWeightUseCase {
  constructor(
    @Inject('BatchItemSpecRepository')
    private readonly repository: BatchItemSpecRepository
  ) {}

  async execute(
    productId: UUID,
    measuredWeightG: number | null
  ): Promise<void> {
    assertWeightG(measuredWeightG, 'Peso da peça')
    // 0 g por peça não existe: para voltar ao padrão do item, remova o peso (null).
    if (measuredWeightG !== null && measuredWeightG <= 0) {
      throw new UnprocessableEntityException(
        'Peso da peça deve ser maior que 0 g. Para remover o peso próprio, envie null.'
      )
    }
    await this.repository.setProductMeasuredWeight(productId, measuredWeightG)
  }
}
