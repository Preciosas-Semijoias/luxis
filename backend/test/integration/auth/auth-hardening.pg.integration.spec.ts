import { createHash } from 'crypto'
import { DataSource } from 'typeorm'
import { AuthService } from '@/modules/auth/application/services/auth.service'
import { PasswordResetRequestStatus as Status } from '@/modules/auth/domain/enums/password-reset-request-status.enum'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { PasswordResetRequestTypeOrmEntity } from '@/shared/infra/persistence/typeorm/auth/password-reset-requests/password-reset-requests.typeorm.entity'
import { PasswordResetRequestTypeOrmRepository } from '@/shared/infra/persistence/typeorm/auth/password-reset-requests/password-reset-requests.typeorm.repository'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { UserTypeOrmRepository } from '@/shared/infra/persistence/typeorm/user/user.typeorm.repository'
import { makeDomainUser } from '../../unit/user/user-fixtures'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest auth-hardening.pg */
const d = pgEnabled ? describe : describe.skip

d('endurecimento do login (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
  }, 60_000)
  afterAll(async () => {
    await drop?.()
  })

  it('login regrava o SHA-256 antigo em scrypt no banco', async () => {
    const users = new UserTypeOrmRepository(ds.getRepository(UserTypeOrmEntity))
    const user = makeDomainUser()
    user.passwordHash = new PasswordHash(
      createHash('sha256').update('Password123!').digest('hex')
    )
    await users.create(user)
    const service = new AuthService(
      users,
      { sign: () => 'token' } as never,
      { log: jest.fn(), warn: jest.fn(), error: jest.fn() } as never,
      {} as never,
      {} as never
    )
    const dto = { email: user.email.getValue(), password: 'Password123!' }

    await service.login(dto)

    const saved = await users.findById(user.id)
    expect(saved?.passwordHash.getValue()).toMatch(/^scrypt\$/)
    expect(saved?.residence.getValue()).toBe(user.residence.getValue())
    await expect(service.login(dto)).resolves.toBeDefined()
  })

  it('encerra só os pedidos abertos da própria pessoa', async () => {
    const rows = ds.getRepository(PasswordResetRequestTypeOrmEntity)
    const requests = new PasswordResetRequestTypeOrmRepository(rows)
    const mine = '11111111-1111-4111-8111-111111111111'
    const other = '22222222-2222-4222-8222-222222222222'
    const add = (userId: string, status: Status, token: string) =>
      rows.save({
        userId: userId as never,
        username: 'u',
        email: 'u@preciosas.dev',
        phone: '11999999999',
        token,
        status
      })
    await add(mine, Status.PENDING, 'a')
    await add(mine, Status.APPROVED, 'b')
    await add(mine, Status.COMPLETED, 'c')
    await add(other, Status.APPROVED, 'd')

    await requests.closeOpenByUserId(mine)

    const found = await rows.find({ order: { token: 'ASC' } })
    expect(found.map((r) => r.status)).toEqual([
      Status.REJECTED,
      Status.REJECTED,
      Status.COMPLETED,
      Status.APPROVED
    ])
    expect(found[0].rejectedAt).toBeInstanceOf(Date)
  })
})
