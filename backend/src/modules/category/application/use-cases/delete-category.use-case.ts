import { CategoryRepository } from '@/modules/category/domain/repositories/category.repository'
import {
  ConflictException,
  Injectable,
  Inject,
  NotFoundException
} from '@nestjs/common'
import { UUID } from 'crypto'
import {
  isForeignKeyViolation,
  PROMOTION_TARGET_DELETE_MESSAGE,
  PROMOTION_TARGET_FKS,
  violatedConstraint
} from '@/shared/common/utils/pg-errors'

@Injectable()
export class DeleteCategoryUseCase {
  constructor(
    @Inject('CategoryRepository')
    private readonly CategoryRepository: CategoryRepository
  ) {}

  async execute(id: UUID): Promise<void> {
    let category = await this.CategoryRepository.findById(id)
    if (!category) {
      throw new NotFoundException('Category not found')
    }

    try {
      return await this.CategoryRepository.delete(id)
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        const constraint = violatedConstraint(error)
        throw new ConflictException(
          constraint && PROMOTION_TARGET_FKS.includes(constraint)
            ? `Esta categoria ${PROMOTION_TARGET_DELETE_MESSAGE}`
            : 'Esta categoria tem registros vinculados e não pode ser excluída.'
        )
      }
      throw error
    }
  }
}
