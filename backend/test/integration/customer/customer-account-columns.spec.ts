import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { Email } from '@/modules/customer/domain/value-objects/email.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'

/**
 * Roda contra um Postgres REAL já migrado (precisa de citext e dos índices
 * parciais, que o pg-mem não reproduz). Ative com:
 *   PRECIOSAS_PG_TEST_DB=preciosas_t23 [DB_HOST/DB_PORT/DB_USER/DB_PASSWORD] npm --prefix backend test -- customer-account-columns
 * Sem a variável, a suíte é ignorada (CI sem Postgres).
 */
const dbName = process.env.PRECIOSAS_PG_TEST_DB
const d = dbName ? describe : describe.skip

d('customers: colunas de conta (Postgres real)', () => {
  let ds: DataSource
  let repo: CustomerTypeOrmRepository

  const novo = (extra = {}) =>
    new Customer(
      randomUUID(),
      new Name('Cliente Teste'),
      new PhoneNumber('11987654321'),
      extra
    )
  const hash = () => randomUUID().replace(/-/g, '').padEnd(64, 'a')

  beforeAll(async () => {
    ds = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5434),
      username: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? 'postgres',
      database: dbName,
      entities: [CustomerTypeOrmEntity],
      synchronize: false
    })
    await ds.initialize()
    repo = new CustomerTypeOrmRepository(
      ds.getRepository(CustomerTypeOrmEntity)
    )
  })

  afterAll(async () => {
    await ds.destroy()
  })

  beforeEach(async () => {
    await ds.query('DELETE FROM sales')
    await ds.query('DELETE FROM customers')
  })

  it('cliente antiga (só nome/telefone) vira LEGACY, sem e-mail nem CPF', async () => {
    const c = await repo.create(novo())
    const lida = await repo.findById(c.id)
    expect(lida?.status).toBe(CustomerStatus.LEGACY)
    expect(lida?.email).toBeUndefined()
    expect(lida?.cpfHash).toBeUndefined()
    expect(lida?.marketingConsent).toBe(false)
  })

  it('vários clientes sem CPF/e-mail/sub (NULL) são permitidos', async () => {
    await repo.create(novo())
    await repo.create(novo())
    await repo.create(novo())
    expect(await repo.findAll()).toHaveLength(3)
  })

  it('dois clientes com o mesmo CPF (hash) → erro de unicidade', async () => {
    const h = hash()
    await repo.create(
      novo({ cpfHash: h, cpfCipher: 'v1:x', cpfMask: '***.***.***-25' })
    )
    await expect(repo.create(novo({ cpfHash: h }))).rejects.toThrow(
      /UQ_customers_cpf_hash/
    )
  })

  it('e-mail é único sem diferenciar maiúsculas (citext)', async () => {
    await repo.create(novo({ email: new Email('Ana@Exemplo.com') }))
    await expect(
      repo.create(novo({ email: new Email('ana@exemplo.com') }))
    ).rejects.toThrow(/UQ_customers_email/)
    const achada = await repo.findByEmail('ANA@exemplo.COM')
    expect(achada?.email).toBe('ana@exemplo.com')
  })

  it('cognito_sub é único quando presente', async () => {
    await repo.create(novo({ cognitoSub: 'sub-1' }))
    await expect(repo.create(novo({ cognitoSub: 'sub-1' }))).rejects.toThrow(
      /UQ_customers_cognito_sub/
    )
    expect((await repo.findByCognitoSub('sub-1'))?.cognitoSub).toBe('sub-1')
    expect(await repo.findByCognitoSub('nao-existe')).toBeNull()
  })

  it('findByCpfHash e round-trip dos campos internos e coordenadas', async () => {
    const h = hash()
    const c = await repo.create(
      novo({
        cpfHash: h,
        cpfCipher: 'v1:cifra',
        cpfMask: '***.***.***-25',
        cep: '01310100',
        lat: -23.56,
        lng: -46.65,
        marketingConsent: true,
        marketingConsentAt: new Date('2026-01-01T00:00:00Z'),
        status: CustomerStatus.ACTIVE
      })
    )
    const lida = await repo.findByCpfHash(h)
    expect(lida?.id).toBe(c.id)
    expect(lida?.cpfCipher).toBe('v1:cifra')
    expect(lida?.lat).toBe(-23.56)
    expect(lida?.lng).toBe(-46.65)
    expect(lida?.cep).toBe('01310100')
    expect(lida?.marketingConsent).toBe(true)
    expect(lida?.status).toBe(CustomerStatus.ACTIVE)
    // e nada interno sai na serialização
    const json = JSON.stringify(lida)
    expect(json).not.toContain(h)
    expect(json).not.toContain('v1:cifra')
    expect(json).not.toContain('01310100')
    expect(await repo.findByCpfHash(hash())).toBeNull()
  })

  it('status fora da lista é barrado pelo banco', async () => {
    const c = await repo.create(novo())
    await expect(
      ds.query(`UPDATE customers SET status = 'XYZ' WHERE id = $1`, [c.id])
    ).rejects.toThrow(/CHK_customers_status/)
  })

  it('atualizar nome/telefone preserva CPF protegido e e-mail', async () => {
    const c = await repo.create(
      novo({ cpfHash: hash(), cpfCipher: 'v1:c', email: new Email('b@x.com') })
    )
    const nova = c.withContact(
      new Name('Novo Nome'),
      new PhoneNumber('11911112222')
    )
    await repo.update(nova)
    const lida = await repo.findById(c.id)
    expect(lida?.name.getValue()).toBe('Novo Nome')
    expect(lida?.cpfCipher).toBe('v1:c')
    expect(lida?.email).toBe('b@x.com')
  })
})
