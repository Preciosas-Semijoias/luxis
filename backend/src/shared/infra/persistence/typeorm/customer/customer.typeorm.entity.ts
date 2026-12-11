import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { UUID } from 'crypto'

// numeric volta como string do driver; coordenadas grosseiras viram number
const numeric = {
  to: (v?: number | null) => v ?? null,
  from: (v?: string | null) =>
    v === null || v === undefined ? null : Number(v)
}

@Entity('customers')
@Check(
  'CHK_customers_status',
  `"status" IN ('LEGACY','PENDING_PROFILE','ACTIVE','DELETED')`
)
@Index('UQ_customers_email', ['email'], { unique: true })
@Index('UQ_customers_cpf_hash', ['cpfHash'], {
  unique: true,
  where: '"cpf_hash" IS NOT NULL'
})
@Index('UQ_customers_cognito_sub', ['cognitoSub'], {
  unique: true,
  where: '"cognito_sub" IS NOT NULL'
})
export class CustomerTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column({ name: 'name' })
  name: string

  @Column({ name: 'phone' })
  phone: string

  @Column({ name: 'email', type: 'citext', nullable: true })
  email: string | null

  @Column({ name: 'cpf_hash', type: 'varchar', nullable: true })
  cpfHash: string | null

  @Column({ name: 'cpf_cipher', type: 'text', nullable: true })
  cpfCipher: string | null

  @Column({ name: 'cpf_mask', type: 'varchar', length: 14, nullable: true })
  cpfMask: string | null

  @Column({ name: 'cep', type: 'varchar', length: 8, nullable: true })
  cep: string | null

  @Column({
    name: 'lat',
    type: 'numeric',
    precision: 8,
    scale: 5,
    nullable: true,
    transformer: numeric
  })
  lat: number | null

  @Column({
    name: 'lng',
    type: 'numeric',
    precision: 8,
    scale: 5,
    nullable: true,
    transformer: numeric
  })
  lng: number | null

  @Column({ name: 'cognito_sub', type: 'varchar', nullable: true })
  cognitoSub: string | null

  @Column({ name: 'marketing_consent', type: 'boolean', default: false })
  marketingConsent: boolean

  @Column({ name: 'marketing_consent_at', type: 'timestamp', nullable: true })
  marketingConsentAt: Date | null

  @Column({ name: 'terms_accepted_at', type: 'timestamp', nullable: true })
  termsAcceptedAt: Date | null

  @Column({
    name: 'terms_version',
    type: 'varchar',
    length: 40,
    nullable: true
  })
  termsVersion: string | null

  @Column({ name: 'status', type: 'varchar', length: 20, default: 'LEGACY' })
  status: string
}
