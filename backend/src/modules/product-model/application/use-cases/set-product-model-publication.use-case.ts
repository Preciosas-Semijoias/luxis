import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { UUID } from 'crypto'

@Injectable()
export class SetProductModelPublicationUseCase {
  constructor(
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository
  ) {}

  /**
   * `publishAt` (só com `published`): agenda a publicação para o futuro; o
   * modelo só entra no site quando a data chega. Sem ele, publica agora.
   */
  async execute(
    id: UUID,
    published: boolean,
    publishAt?: Date
  ): Promise<ProductModel> {
    if (publishAt && !published) {
      throw new BadRequestException(
        'Só é possível agendar quando published é verdadeiro.'
      )
    }
    const now = new Date()
    if (publishAt && publishAt.getTime() <= now.getTime()) {
      throw new BadRequestException(
        'A data de publicação agendada precisa estar no futuro.'
      )
    }
    const model = await this.productModelRepository.findById(id)
    if (!model) {
      throw new NotFoundException('Product model not found')
    }
    if (published) model.publish(publishAt ?? now)
    else model.unpublish()

    return await this.productModelRepository.update(model)
  }
}
