import { UUID } from 'crypto'
import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn
} from 'typeorm'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'

@Entity('campaigns')
@Check('CHK_campaigns_window', `"ends_at" > "starts_at"`)
@Check('CHK_campaigns_header_mode', `"header_mode" IN ('TEXT','BANNER','HERO')`)
@Check('CHK_campaigns_hero_side', `"hero_side" IN ('LEFT','RIGHT')`)
@Check(
  'CHK_campaigns_focus',
  `"desktop_focus_x" BETWEEN 0 AND 100 AND "desktop_focus_y" BETWEEN 0 AND 100 AND "mobile_focus_x" BETWEEN 0 AND 100 AND "mobile_focus_y" BETWEEN 0 AND 100`
)
@Check(
  'CHK_campaigns_image_height',
  `"desktop_height" BETWEEN 120 AND 900 AND "mobile_height" BETWEEN 120 AND 900`
)
@Index('IDX_campaigns_window', ['startsAt', 'endsAt'])
@Index('UQ_campaigns_slug', ['slug'], { unique: true })
export class CampaignTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column('varchar', { name: 'name' })
  name: string

  @Column('varchar', { name: 'slug' })
  slug: string

  @Column('timestamptz', { name: 'starts_at' })
  startsAt: Date

  @Column('timestamptz', { name: 'ends_at' })
  endsAt: Date

  @Column('varchar', { name: 'palette', length: 32 })
  palette: string

  @Column('varchar', { name: 'header_mode', length: 8 })
  headerMode: string

  @Column('varchar', { name: 'title', nullable: true })
  title: string | null

  @Column('varchar', { name: 'subtitle', nullable: true })
  subtitle: string | null

  @Column('varchar', { name: 'button_label', nullable: true })
  buttonLabel: string | null

  @Column('varchar', { name: 'hero_side', length: 5, nullable: true })
  heroSide: string | null

  @Column('varchar', { name: 'desktop_image_url', nullable: true })
  desktopImageUrl: string | null

  @Column('smallint', { name: 'desktop_focus_x', default: 50 })
  desktopFocusX: number

  @Column('smallint', { name: 'desktop_focus_y', default: 50 })
  desktopFocusY: number

  @Column('varchar', { name: 'mobile_image_url', nullable: true })
  mobileImageUrl: string | null

  @Column('smallint', { name: 'mobile_focus_x', default: 50 })
  mobileFocusX: number

  @Column('smallint', { name: 'mobile_focus_y', default: 50 })
  mobileFocusY: number

  @Column('smallint', { name: 'desktop_height', default: 420 })
  desktopHeight: number

  @Column('smallint', { name: 'mobile_height', default: 360 })
  mobileHeight: number

  @Column('varchar', { name: 'home_title', nullable: true })
  homeTitle: string | null

  @Column('text', { name: 'home_text', nullable: true })
  homeText: string | null

  @Column('varchar', { name: 'home_desktop_image_url', nullable: true })
  homeDesktopImageUrl: string | null

  @Column('varchar', { name: 'home_mobile_image_url', nullable: true })
  homeMobileImageUrl: string | null

  @Column('timestamptz', { name: 'archived_at', nullable: true })
  archivedAt: Date | null

  @ForeignKey(() => UserTypeOrmEntity, { name: 'FK_campaigns_created_by' })
  @Column('uuid', { name: 'created_by' })
  createdBy: UUID

  @Column('timestamptz', { name: 'created_at', default: () => 'now()' })
  createdAt: Date
}
