import { ConflictException, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { EntityManager, In, QueryFailedError, Repository } from 'typeorm'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelMapper } from '@/shared/infra/persistence/typeorm/product-model/mappers/product-model.mapper'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { generateUniqueSlug } from '@/modules/product-model/domain/services/generate-unique-slug'
import {
  ACCENT_FROM,
  ACCENT_TO
} from '@/modules/product-model/domain/model-identity-key'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelSlugHistoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-slug-history.typeorm.entity'
import { UUID } from 'crypto'

const IDENTITY_INDEX = 'UQ_product_models_identity_category'
const DUPLICATE_NAME_MESSAGE =
  'Já existe um modelo com este nome nesta categoria.'

function isIdentityConflict(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false
  const driver = error.driverError as { code?: string; constraint?: string }
  return driver?.code === '23505' && driver?.constraint === IDENTITY_INDEX
}

// Galeria sempre vem junto, na ordem de exibição.
const WITH_IMAGES = {
  relations: { images: true },
  order: { images: { position: 'ASC' as const } }
}

@Injectable()
export class ProductModelTypeOrmRepository implements ProductModelRepository {
  constructor(
    @InjectRepository(ProductModelTypeOrmEntity)
    private readonly repository: Repository<ProductModelTypeOrmEntity>
  ) {}

  async findAll(): Promise<ProductModel[]> {
    const entities = await this.repository.find(WITH_IMAGES)
    return entities.map(ProductModelMapper.toDomain)
  }

  async findById(id: UUID): Promise<ProductModel | null> {
    const entity = await this.repository.findOne({
      where: { id },
      ...WITH_IMAGES
    })
    if (!entity) return null
    return ProductModelMapper.toDomain(entity)
  }

  async findManyByIds(ids: UUID[]): Promise<ProductModel[]> {
    const entities = await this.repository.find({
      where: { id: In(ids) },
      ...WITH_IMAGES
    })
    return entities.map(ProductModelMapper.toDomain)
  }

  async existsBySlug(slug: string, ignoreId?: UUID): Promise<boolean> {
    const qb = this.repository
      .createQueryBuilder('m')
      .where('m.slug = :slug', { slug })
    if (ignoreId) qb.andWhere('m.id <> :ignoreId', { ignoreId })
    if ((await qb.getCount()) > 0) return true
    // Slug de modelo unido a outro continua reservado: o link antigo precisa seguir
    // levando ao sobrevivente (só o próprio sobrevivente pode voltar a usá-lo).
    const merges = this.repository.manager
      .getRepository(ProductModelMergeTypeOrmEntity)
      .createQueryBuilder('g')
      .where('g.oldSlug = :slug', { slug })
    if (ignoreId) merges.andWhere('g.keptId <> :ignoreId', { ignoreId })
    if ((await merges.getCount()) > 0) return true
    // Slug que outro modelo publicado deixou de usar também fica reservado.
    const aliases = this.repository.manager
      .getRepository(ProductModelSlugHistoryTypeOrmEntity)
      .createQueryBuilder('h')
      .where('h.slug = :slug', { slug })
    if (ignoreId)
      aliases.andWhere('h.productModelId <> :ignoreId', { ignoreId })
    return (await aliases.getCount()) > 0
  }

  async findByIdentity(
    name: string,
    categoryId: UUID
  ): Promise<ProductModel | null> {
    // A chave é calculada no banco com a mesma expressão do gatilho (uma só fonte da
    // verdade): caixa, acento e espaços não podem divergir entre TS e SQL.
    const entity = await this.repository
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.images', 'i')
      .where(
        `m.identity_key = btrim(regexp_replace(translate(lower(:name), '${ACCENT_FROM}', '${ACCENT_TO}'), '\\s+', ' ', 'g'))`,
        { name }
      )
      .andWhere('m.category_id = :categoryId', { categoryId })
      .orderBy('i.position', 'ASC')
      .getOne()
    return entity ? ProductModelMapper.toDomain(entity) : null
  }

  async findOrCreate(model: ProductModel): Promise<ProductModel> {
    const name = model.name.getValue()
    // A colisão pode vir do índice (nome+categoria: outra chamada ganhou) ou do slug
    // (outro modelo pegou o mesmo slug entre a consulta e o insert): relê e tenta de novo.
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await this.findByIdentity(name, model.categoryId)
      if (existing) return existing
      model.slug = await generateUniqueSlug(name, this)
      const entity = ProductModelMapper.toTypeOrm(model)
      await this.repository
        .createQueryBuilder()
        .insert()
        .into(ProductModelTypeOrmEntity)
        .values(entity)
        .orIgnore()
        .execute()
      // `identifiers` vem preenchido mesmo quando o ON CONFLICT ignorou o insert:
      // o que vale é a linha existir. Se não existe, outra chamada ganhou (ou o slug
      // colidiu) e a próxima volta do laço relê o vencedor ou gera outro slug.
      const created = await this.findById(model.id)
      if (created) return created
    }
    throw new ConflictException(DUPLICATE_NAME_MESSAGE)
  }

  async create(model: ProductModel): Promise<ProductModel> {
    // Rede de segurança: criadores que não informam slug (ex.: lote) ganham um.
    if (!model.slug) {
      model.slug = await generateUniqueSlug(model.name.getValue(), this)
    }
    return this.persist(model)
  }

  async update(model: ProductModel): Promise<ProductModel> {
    return this.persist(model)
  }

  /** Grava o modelo e substitui a galeria na mesma transação. */
  private async persist(model: ProductModel): Promise<ProductModel> {
    const entity = ProductModelMapper.toTypeOrm(model)
    try {
      await this.saveWithGallery(model, entity)
    } catch (error) {
      if (isIdentityConflict(error))
        throw new ConflictException(DUPLICATE_NAME_MESSAGE)
      throw error
    }
    return (await this.findById(model.id)) as ProductModel
  }

  private async saveWithGallery(
    model: ProductModel,
    entity: ProductModelTypeOrmEntity
  ): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const before = await manager
        .getRepository(ProductModelTypeOrmEntity)
        .findOne({
          where: { id: model.id },
          select: { id: true, slug: true, publishedAt: true }
        })
      await manager.save(entity)
      await this.recordSlugChange(manager, model, before)
      const images = manager.getRepository(ProductModelImageTypeOrmEntity)
      // Apaga antes de inserir para respeitar o único (modelo, posição).
      await images.delete({ productModelId: model.id })
      if (model.images.length > 0) {
        await images.insert(
          model.images.map((i) => ({
            productModelId: model.id,
            url: i.url,
            alt: i.alt,
            position: i.position,
            focusX: i.focusX,
            focusY: i.focusY
          }))
        )
      }
    })
  }

  /**
   * Modelo publicado que troca de slug deixa o antigo como alias (links e
   * favoritos guardados seguem valendo); quem volta a um slug antigo o tira
   * do histórico.
   */
  private async recordSlugChange(
    manager: EntityManager,
    model: ProductModel,
    before: Pick<ProductModelTypeOrmEntity, 'slug' | 'publishedAt'> | null
  ): Promise<void> {
    const history = manager.getRepository(ProductModelSlugHistoryTypeOrmEntity)
    const current = model.slug?.getValue()
    if (current) {
      await history.delete({ slug: current, productModelId: model.id })
    }
    if (!before?.publishedAt || !before.slug || before.slug === current) return
    await history
      .createQueryBuilder()
      .insert()
      .values({ slug: before.slug, productModelId: model.id })
      .orIgnore()
      .execute()
  }

  async delete(id: UUID): Promise<void> {
    await this.repository.delete(id)
  }

  async isImageUrlReferenced(url: string): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `SELECT 1 WHERE EXISTS (SELECT 1 FROM product_model_images WHERE url = $1)
              OR EXISTS (SELECT 1 FROM product_models WHERE photo_url = $1)`,
      [url]
    )
    return rows.length > 0
  }

  async hasSpecs(id: UUID): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `SELECT 1 WHERE EXISTS (SELECT 1 FROM model_supplier_specs WHERE model_id = $1)
              OR EXISTS (SELECT 1 FROM batch_item_specs WHERE model_id = $1)`,
      [id]
    )
    return rows.length > 0
  }
}
