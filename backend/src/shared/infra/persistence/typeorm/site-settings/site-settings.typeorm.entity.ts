import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm'

/** Linha única (id sempre 1, garantido por CHECK na migração). */
@Entity('site_settings')
export class SiteSettingsTypeOrmEntity {
  @PrimaryColumn('smallint', { name: 'id', default: 1 })
  id: number

  @Column('varchar', {
    name: 'admin_whatsapp',
    length: 13,
    default: '5500000000000'
  })
  adminWhatsapp: string

  @Column('integer', { name: 'radius_km', default: 30 })
  radiusKm: number

  @Column('numeric', {
    name: 'tie_band_km',
    precision: 5,
    scale: 2,
    default: 1,
    // numeric volta como string do driver
    transformer: {
      to: (value?: number) => value,
      from: (value?: string | number | null) =>
        value === null || value === undefined ? value : Number(value)
    }
  })
  tieBandKm: number

  @Column('varchar', {
    name: 'instagram_url',
    default: 'https://www.instagram.com/preciosastt_semijoias/'
  })
  instagramUrl: string

  @Column('varchar', {
    name: 'business_name',
    default: 'Preciosas Semijoias'
  })
  businessName: string

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}
