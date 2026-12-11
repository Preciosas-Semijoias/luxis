import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import {
  SiteSettingsPatch,
  SiteSettingsRepository
} from '@/modules/site-settings/domain/repositories/site-settings.repository'
import { SiteSettingsTypeOrmEntity } from '@/shared/infra/persistence/typeorm/site-settings/site-settings.typeorm.entity'

const SINGLE_ROW_ID = 1

@Injectable()
export class SiteSettingsTypeOrmRepository implements SiteSettingsRepository {
  constructor(
    @InjectRepository(SiteSettingsTypeOrmEntity)
    private readonly repository: Repository<SiteSettingsTypeOrmEntity>
  ) {}

  async get(): Promise<SiteSettings> {
    const row = await this.repository.findOne({ where: { id: SINGLE_ROW_ID } })
    if (!row) throw new NotFoundException('Site settings not found')
    return this.toDomain(row)
  }

  async update(patch: SiteSettingsPatch): Promise<SiteSettings> {
    if (Object.keys(patch).length > 0) {
      await this.repository.update({ id: SINGLE_ROW_ID }, patch)
    }
    return this.get()
  }

  private toDomain(row: SiteSettingsTypeOrmEntity): SiteSettings {
    return new SiteSettings(
      row.adminWhatsapp,
      row.radiusKm,
      row.tieBandKm,
      row.instagramUrl,
      row.businessName,
      row.updatedAt
    )
  }
}
