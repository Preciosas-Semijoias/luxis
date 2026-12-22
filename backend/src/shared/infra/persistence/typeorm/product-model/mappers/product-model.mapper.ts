import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Description } from '@/shared/common/value-object/description.vo'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { ProductModelImage } from '@/modules/product-model/domain/entities/product-model-image.entity'
import { modelIdentityKey } from '@/modules/product-model/domain/model-identity-key'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'

export class ProductModelMapper {
  static toDomain(entity: ProductModelTypeOrmEntity): ProductModel {
    return new ProductModel(
      entity.id,
      new ModelName(entity.name),
      entity.categoryId,
      new Currency(entity.suggestedPrice),
      entity.status,
      entity.description ? new Description(entity.description) : undefined,
      entity.photoUrl ? new ImageURL(entity.photoUrl) : undefined,
      entity.slug ? new Slug(entity.slug) : undefined,
      entity.publishedAt ?? null,
      entity.isFeatured ?? false,
      entity.sortOrder ?? 0,
      [...(entity.images ?? [])]
        .sort((a, b) => a.position - b.position)
        .map(
          (i) =>
            new ProductModelImage(
              i.url,
              i.position,
              i.alt,
              i.id,
              i.focusX,
              i.focusY
            )
        ),
      entity.code ?? undefined
    )
  }

  static toTypeOrm(model: ProductModel): ProductModelTypeOrmEntity {
    const entity = new ProductModelTypeOrmEntity()
    entity.id = model.id
    entity.name = model.name.getValue()
    entity.identityKey = modelIdentityKey(entity.name)
    entity.categoryId = model.categoryId
    entity.code = model.code ?? null
    entity.suggestedPrice = model.suggestedPrice.getValue()
    entity.status = model.status
    entity.description = model.description?.getValue() ?? ''
    entity.photoUrl = model.photoUrl?.getValue() ?? ''
    entity.slug = model.slug?.getValue() as string
    entity.publishedAt = model.publishedAt
    entity.isFeatured = model.isFeatured
    entity.sortOrder = model.sortOrder
    // A galeria é gravada à parte pelo repositório (delete + insert na transação).
    return entity
  }

  static toPersistence(productModel: ProductModel): any {
    return {
      id: productModel.id,
      name: productModel.name.getValue(),
      categoryId: productModel.categoryId,
      suggestedPrice: productModel.suggestedPrice.getValue(),
      description: productModel.description?.getValue(),
      photoUrl: productModel.photoUrl?.getValue(),
      status: productModel.status,
      code: productModel.code,
      slug: productModel.slug?.getValue(),
      publishedAt: productModel.publishedAt,
      isFeatured: productModel.isFeatured,
      sortOrder: productModel.sortOrder,
      images: productModel.images
    }
  }

  static toResponse(productModel: ProductModel): any {
    return {
      id: productModel.id,
      name: productModel.name.getValue(),
      categoryId: productModel.categoryId,
      suggestedPrice: productModel.suggestedPrice.getValue(),
      description: productModel.description?.getValue(),
      photoUrl: productModel.photoUrl?.getValue(),
      status: productModel.status,
      code: productModel.code,
      slug: productModel.slug?.getValue(),
      publishedAt: productModel.publishedAt,
      isFeatured: productModel.isFeatured,
      sortOrder: productModel.sortOrder,
      images: productModel.images
    }
  }
}
