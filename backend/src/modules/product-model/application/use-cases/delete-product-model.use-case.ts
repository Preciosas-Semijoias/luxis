import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { MediaService } from '@/shared/infra/media/media.service'
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { deleteUnreferencedImages } from '@/shared/infra/media/delete-unreferenced-images'
import { UUID } from 'crypto'
import {
  isForeignKeyViolation,
  PROMOTION_TARGET_DELETE_MESSAGE,
  PROMOTION_TARGET_FKS,
  violatedConstraint
} from '@/shared/common/utils/pg-errors'

@Injectable()
export class DeleteProductModelUseCase {
  constructor(
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository,
    private readonly media: MediaService
  ) {}

  async execute(id: UUID): Promise<void> {
    let productModel = await this.productModelRepository.findById(id)
    if (!productModel) {
      throw new NotFoundException('Product Model not found')
    }
    // Antes de apagar qualquer coisa (inclusive a imagem): as FKs de combinado e
    // conferência são RESTRICT, então o DELETE falharia depois da imagem já ter ido.
    if (await this.productModelRepository.hasSpecs(id)) {
      throw new ConflictException(
        'Este modelo tem combinado ou conferência registrados. Remova o combinado do modelo e use um modelo novo; a conferência de lotes já feita não pode ser apagada.'
      )
    }
    // Apaga o modelo ANTES da imagem: se o DELETE falhar (inclusive por FK numa
    // corrida com um combinado novo), a imagem continua no ar e o modelo intacto.
    try {
      await this.productModelRepository.delete(id)
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        const constraint = violatedConstraint(error)
        if (constraint && PROMOTION_TARGET_FKS.includes(constraint)) {
          throw new ConflictException(
            `Este modelo ${PROMOTION_TARGET_DELETE_MESSAGE}`
          )
        }
        throw new ConflictException(
          'Este modelo ganhou histórico (combinado, conferência ou peças) enquanto era excluído; não pode ser apagado.'
        )
      }
      throw error
    }
    // O modelo já foi apagado; imagem órfã é só lixo. Só apaga o objeto se
    // nenhum outro modelo ainda usa a mesma URL (imagem compartilhada).
    const urls = new Set<string>(productModel.images.map((img) => img.url))
    if (productModel.photoUrl) urls.add(productModel.photoUrl.getValue())
    await deleteUnreferencedImages(
      this.productModelRepository,
      this.media,
      urls
    )
  }
}
