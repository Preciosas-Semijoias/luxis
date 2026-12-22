import { Column, Entity, PrimaryColumn, Unique } from 'typeorm'
import { UUID } from 'crypto'
import { CategoryStatus } from '@/modules/category/domain/enums/category.enum'

@Entity('categories')
@Unique('UQ_categories_code', ['code'])
export class CategoryTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column({ name: 'name' })
  name: string

  /** Sigla da tag e do número de série; vazia só até o repositório gerar. */
  @Column('varchar', { name: 'code', length: 4, nullable: true })
  code: string | null

  @Column({ name: 'description', nullable: true })
  description: string

  @Column('enum', { name: 'status', enum: CategoryStatus })
  status: CategoryStatus
}
