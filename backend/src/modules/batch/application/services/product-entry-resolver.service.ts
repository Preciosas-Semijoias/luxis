import { Currency } from '@/shared/common/value-object/currency.vo'
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { CategoryRepository } from '@/modules/category/domain/repositories/category.repository'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { ImageURL } from '@/modules/product-model/domain/value-objects/image-url.vo'
import { Description } from '@/shared/common/value-object/description.vo'
import { ProductEntryDto } from '@/modules/batch/application/dtos/product-entry-dto'
import { ResolvedProductEntry } from '@/modules/batch/application/models/resolved-product-entry.model'
import { ModelName } from '@/modules/product-model/domain/value-objects/model-name.vo'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'

@Injectable()
export class ProductEntryResolver {
  constructor(
    @Inject('ProductModelRepository')
    private readonly productModelRepo: ProductModelRepository,
    @Inject('CategoryRepository')
    private readonly categoryRepo: CategoryRepository,
    private readonly logger: CustomLogger
  ) {}

  async resolve(entry: ProductEntryDto): Promise<ResolvedProductEntry> {
    let model = entry.modelId
      ? await this.productModelRepo.findById(entry.modelId)
      : null

    if (
      !model &&
      (!entry.modelName ||
        !entry.categoryId ||
        !entry.salePrice ||
        !entry.unitCost)
    ) {
      throw new BadRequestException(
        'Informe nome do modelo, categoria, custo e preço de venda.'
      )
    }

    if (!model) {
      model = await this.productModelRepo.findOrCreate(
        new ProductModel(
          crypto.randomUUID(),
          new ModelName(entry.modelName!),
          entry.categoryId!,
          new Currency(entry.salePrice!),
          ProductModelStatus.USED,
          new Description(''),
          new ImageURL(
            entry.photoUrl ??
              'https://dummyimage.com/500x500/cccccc/000000.png&text=Preciosas+Semijoias'
          ),
          undefined,
          null,
          false,
          0,
          [],
          entry.modelCode
        )
      )
    }

    let category = await this.categoryRepo.findById(model.categoryId)
    if (!category)
      throw new NotFoundException(`Category not found for model ${model.id}`)

    // Registro sem sigla (criado fora do sistema): gravar gera uma.
    if (!category.code) category = await this.categoryRepo.update(category)
    if (!model.code) model = await this.productModelRepo.update(model)

    this.logger.log(`Resolved product entry: ${JSON.stringify(entry)}`)

    return new ResolvedProductEntry(
      model.id,
      model.code!,
      category.code!,
      new Unit(entry.quantity),
      new Currency(entry.unitCost),
      new Currency(entry.salePrice)
    )
  }
}
