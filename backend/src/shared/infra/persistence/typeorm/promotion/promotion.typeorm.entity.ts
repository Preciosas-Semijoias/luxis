import { UUID } from 'crypto'
import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn
} from 'typeorm'
import { CampaignTypeOrmEntity } from '@/shared/infra/persistence/typeorm/campaign/campaign.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'

@Entity('promotions')
@Check('CHK_promotions_kind', `"kind" IN ('FIXED_PRICE','PERCENT_OFF')`)
@Check('CHK_promotions_window', `"ends_at" > "starts_at"`)
@Index('IDX_promotions_window', ['startsAt', 'endsAt'])
export class PromotionTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column('varchar', { name: 'name' })
  name: string

  @Column('varchar', { name: 'kind', length: 16 })
  kind: string

  @Column('timestamptz', { name: 'starts_at' })
  startsAt: Date

  @Column('timestamptz', { name: 'ends_at' })
  endsAt: Date

  @Column('timestamptz', { name: 'ended_at', nullable: true })
  endedAt: Date | null

  @Index('IDX_promotions_campaign_id')
  @ForeignKey(() => CampaignTypeOrmEntity, {
    name: 'FK_promotions_campaign',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'campaign_id', nullable: true })
  campaignId: UUID | null

  @ForeignKey(() => UserTypeOrmEntity, { name: 'FK_promotions_created_by' })
  @Column('uuid', { name: 'created_by' })
  createdBy: UUID

  @Column('timestamptz', { name: 'created_at', default: () => 'now()' })
  createdAt: Date
}
