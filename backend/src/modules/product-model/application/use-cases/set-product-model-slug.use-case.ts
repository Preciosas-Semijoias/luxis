import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { UUID } from 'crypto'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { BadRequestException } from '@nestjs/common'

@Injectable()
export class SetProductModelSlugUseCase {
  constructor(
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository
  ) {}

  async execute(id: UUID, rawSlug: string): Promise<ProductModel> {
    const model = await this.productModelRepository.findById(id)
    if (!model) {
      throw new NotFoundException('Product model not found')
    }
    const slug = new Slug(rawSlug)
    if (await this.productModelRepository.existsBySlug(slug.getValue(), id)) {
      throw new BadRequestException(
        'Este slug já está em uso por outro modelo.'
      )
    }
    model.setSlug(slug)

    return await this.productModelRepository.update(model)
  }
}
