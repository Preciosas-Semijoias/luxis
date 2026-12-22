import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { CreateProductModelDto } from '@/modules/product-model/application/dtos/create-product-model.dto'
import { MediaService } from '@/shared/infra/media/media.service'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { Inject, Injectable } from '@nestjs/common'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Description } from '@/shared/common/value-object/description.vo'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { generateUniqueSlug } from '@/modules/product-model/domain/services/generate-unique-slug'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'

@Injectable()
export class CreateProductModelUseCase {
  constructor(
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository,
    private readonly media: MediaService
  ) {}

  async execute(input: CreateProductModelDto): Promise<ProductModel> {
    let photoUrl
    if (input.photoUrl) {
      this.media.assertOwnUrl(input.photoUrl)
      photoUrl = new ImageURL(input.photoUrl)
    }
    const model = new ProductModel(
      crypto.randomUUID(),
      new ModelName(input.name),
      input.categoryId,
      new Currency(input.suggestedPrice),
      ProductModelStatus.ACTIVE,
      input.description ? new Description(input.description) : undefined,
      photoUrl,
      await generateUniqueSlug(input.name, this.productModelRepository),
      null,
      false,
      0,
      [],
      input.code
    )
    // A foto informada vira a imagem de posição 0 da galeria.
    if (photoUrl) model.setImages([{ url: photoUrl.getValue() }])
    return await this.productModelRepository.create(model)
  }
}
