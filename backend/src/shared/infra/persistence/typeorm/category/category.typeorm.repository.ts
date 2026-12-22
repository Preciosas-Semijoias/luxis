import {
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { isUniqueViolation } from '@/shared/infra/persistence/typeorm/unique-violation'
import {
  CATEGORY_CODE_SIZE,
  categoryCodeFor,
  pickCode
} from '@/shared/domain/codes'
import { Category } from '@/modules/category/domain/entities/category.entity'
import { CategoryRepository } from '@/modules/category/domain/repositories/category.repository'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CategoryMapper } from '@/shared/infra/persistence/typeorm/category/mappers/category.mapper'
import { CategoryStatus } from '@/modules/category/domain/enums/category.enum'
import { UUID } from 'crypto'

@Injectable()
export class CategoryTypeOrmRepository implements CategoryRepository {
  constructor(
    @InjectRepository(CategoryTypeOrmEntity)
    private readonly repository: Repository<CategoryTypeOrmEntity>
  ) {}

  async findAll(): Promise<Category[]> {
    const entities = await this.repository.find()
    return entities.map(CategoryMapper.toDomain)
  }

  async findById(id: UUID): Promise<Category | null> {
    const entity = await this.repository.findOne({ where: { id } })
    if (!entity) return null
    return CategoryMapper.toDomain(entity)
  }

  async findManyByIds(ids: UUID[]): Promise<Category[]> {
    if (ids.length === 0) return []

    const entities = await this.repository.findBy({ id: In(ids) })
    return entities.map(CategoryMapper.toDomain)
  }

  async create(category: Category): Promise<Category> {
    return this.persist(category)
  }

  async update(category: Category): Promise<Category> {
    return this.persist(category)
  }

  async suggestCode(name: string): Promise<string> {
    return this.codeFor(name)
  }

  /** Sigla pedida (livre) ou sugerida pelo nome. */
  private async codeFor(
    name: string,
    requested?: string,
    ignoreId?: UUID
  ): Promise<string> {
    const others = (
      await this.repository.find({
        select: { id: true, name: true, code: true }
      })
    ).filter((c) => c.id !== ignoreId)
    return pickCode(
      others,
      CATEGORY_CODE_SIZE,
      (taken) => categoryCodeFor(name, taken),
      requested
    )
  }

  private async persist(category: Category): Promise<Category> {
    const entity = CategoryMapper.toTypeOrm(category)
    entity.code = await this.codeFor(entity.name, category.code, entity.id)
    try {
      return CategoryMapper.toDomain(await this.repository.save(entity))
    } catch (error) {
      if (isUniqueViolation(error, 'UQ_categories_code'))
        throw new ConflictException(
          `A sigla ${entity.code} acabou de ser usada por outra categoria. Escolha outra.`
        )
      throw error
    }
  }

  async updateStatus(id: UUID, status: CategoryStatus): Promise<Category> {
    await this.repository.update(id, { status })
    const updatedEntity = await this.repository.findOne({ where: { id } })
    if (!updatedEntity) throw new NotFoundException('Category not found')
    return CategoryMapper.toDomain(updatedEntity)
  }

  async delete(id: UUID): Promise<void> {
    await this.repository.delete(id)
  }
}
