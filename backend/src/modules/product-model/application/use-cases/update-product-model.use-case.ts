import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { deleteUnreferencedImages } from '@/shared/infra/media/delete-unreferenced-images'
import { UUID } from 'crypto'
import { UpdateProductModelDto } from '@/modules/product-model/application/dtos/update-product-model.dto'
import { MediaService } from '@/shared/infra/media/media.service'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Description } from '@/shared/common/value-object/description.vo'
import { generateUniqueSlug } from '@/modules/product-model/domain/services/generate-unique-slug'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'

@Injectable()
export class UpdateProductModelUseCase {
  constructor(
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository,
    private readonly media: MediaService
  ) {}

  async execute(id: UUID, input: UpdateProductModelDto): Promise<ProductModel> {
    let model = await this.productModelRepository.findById(id)
    if (!model) {
      throw new NotFoundException('Model not found')
    }

    let photoUrl: ImageURL | undefined = undefined
    if (input.photoUrl) {
      // Reenviar a foto/galeria já salva (legada) é permitido; só URL nova é validada.
      const saved =
        input.photoUrl === model.photoUrl?.getValue() ||
        model.images.some((img) => img.url === input.photoUrl)
      if (!saved) this.media.assertOwnUrl(input.photoUrl)
      photoUrl = new ImageURL(input.photoUrl)
    }

    const nameChanged = !!input.name && input.name !== model.name.getValue()
    // URL estável: o slug de um modelo publicado não muda ao renomear.
    const slug =
      nameChanged && !model.isPublished
        ? await generateUniqueSlug(input.name!, this.productModelRepository, id)
        : model.slug

    const previous = model
    // Em outra categoria a sigla antiga pode ter dono: sem uma pedida, sugere.
    const movedCategory =
      !!input.categoryId && input.categoryId !== model.categoryId
    model = new ProductModel(
      id,
      input.name ? new ModelName(input.name) : model.name,
      input.categoryId ?? model.categoryId,
      input.suggestedPrice
        ? new Currency(input.suggestedPrice)
        : model.suggestedPrice,
      input.status ?? model.status,
      input.description
        ? new Description(input.description)
        : model.description,
      photoUrl ?? model.photoUrl,
      slug,
      previous.publishedAt,
      previous.isFeatured,
      previous.sortOrder,
      previous.images,
      input.code ?? (movedCategory ? undefined : previous.code)
    )
    // Trocar a foto principal reflete na imagem de posição 0 da galeria.
    if (photoUrl && previous.images.length > 0) {
      model.setImages(
        previous.images.map((img, i) => ({
          url: i === 0 ? photoUrl.getValue() : img.url,
          alt: img.alt,
          // Foco é da foto: URL nova volta ao centro; a mesma URL preserva.
          ...(i === 0 && img.url !== photoUrl.getValue()
            ? {}
            : { focusX: img.focusX, focusY: img.focusY })
        }))
      )
    } else if (photoUrl) {
      model.setImages([{ url: photoUrl.getValue() }])
    }
    const updated = await this.productModelRepository.update(model)
    // A foto/imagem 0 que saiu é apagada do S3 se nada mais a referencia.
    if (photoUrl) {
      const removed = [
        previous.photoUrl?.getValue(),
        previous.images[0]?.url
      ].filter((url): url is string => !!url && url !== photoUrl.getValue())
      await deleteUnreferencedImages(
        this.productModelRepository,
        this.media,
        removed
      )
    }
    return updated
  }
}
