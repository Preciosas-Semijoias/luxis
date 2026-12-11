import { Column, Entity, PrimaryColumn, Index } from 'typeorm'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { UUID } from 'crypto'

/** numeric volta como string do driver. */
const coordinateTransformer = {
  to: (value?: number | null) => value,
  from: (value?: string | number | null) =>
    value === null || value === undefined ? null : Number(value)
}

@Entity('users')
@Index('IDX_users_role', ['role'])
@Index('IDX_users_status', ['status'])
export class UserTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column({ name: 'name' })
  name: string

  @Column({ name: 'surname' })
  surname: string

  @Column({ name: 'phone' })
  phone: string

  @Column({ name: 'email', unique: true })
  email: string

  @Column({ name: 'password_hash' })
  passwordHash: string

  @Column('enum', { name: 'role', enum: Role })
  role: Role

  @Column({ name: 'residence' })
  residence: string

  @Column('enum', { name: 'status', enum: UserStatus })
  status: UserStatus

  @Column('boolean', { name: 'orders_opt_in', default: false })
  ordersOptIn: boolean

  /** Coordenadas grosseiras derivadas do CEP (ou ajustadas pela administração). */
  @Column('numeric', {
    name: 'lat',
    precision: 8,
    scale: 5,
    nullable: true,
    transformer: coordinateTransformer
  })
  lat: number | null

  @Column('numeric', {
    name: 'lng',
    precision: 8,
    scale: 5,
    nullable: true,
    transformer: coordinateTransformer
  })
  lng: number | null

  @Column('timestamp', { name: 'last_order_at', nullable: true })
  lastOrderAt: Date | null
}
