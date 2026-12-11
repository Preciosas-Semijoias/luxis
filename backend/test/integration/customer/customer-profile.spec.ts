import { randomBytes, randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { CustomerCpfService } from '@/modules/customer/application/services/customer-cpf.service'
import { CustomerProfileService } from '@/modules/customer/application/services/customer-profile.service'
import {
  ANONYMIZED_NAME,
  anonymizedPhoneFor,
  isAnonymizedPhone
} from '@/modules/customer/domain/anonymization'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { CustomerPortfolioCustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio-customer.typeorm.entity'
import { CustomerPortfolioTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'
import { LocalCpfVault } from '@/shared/infra/crypto/local-cpf-vault'

/**
 * Perfil da cliente contra um Postgres REAL já migrado (citext, índices únicos
 * parciais e a FK/consulta de vendas). Ative com:
 *   PRECIOSAS_PG_TEST_DB=preciosas_t25 [DB_HOST/DB_PORT/DB_USER/DB_PASSWORD] npm --prefix backend test -- customer-profile
 * Sem a variável, a suíte é ignorada (CI sem Postgres).
 */
const dbName = process.env.PRECIOSAS_PG_TEST_DB
const d = dbName ? describe : describe.skip

const CPF_A = '529.982.247-25'
const CPF_B = '111.444.777-35'

d('perfil da cliente (Postgres real)', () => {
  let ds: DataSource
  let repo: CustomerTypeOrmRepository
  let cognito: FakeCognitoAdapter
  let service: CustomerProfileService
  let cpfService: CustomerCpfService
  let portfolioHolders: Map<string, number>

  const hoje = () => new Date().toISOString().slice(0, 10)
  const venda = (customerId: string) =>
    ds.query(
      `INSERT INTO sales (id, customer_id, reseller_id, product_ids, sale_date, total_amount,
                          payment_method, number_installments, installments_interval, status)
       VALUES ($1, $2, $3, '{}', $4, 100, 'PIX', 1, 30, 'CONFIRMED')`,
      [randomUUID(), customerId, randomUUID(), hoje()]
    )

  /** Cria a conta no fake e devolve o principal (sub + e-mail). */
  const novaConta = async () => {
    const email = `t25-${randomUUID().slice(0, 8)}@example.com`
    await cognito.signUp(email, 'Senha12345x')
    await cognito.confirmSignUp(email, '123456')
    const user = await cognito.adminGetUserByEmail(email)
    return { sub: user?.sub as string, email }
  }

  const body = {
    name: 'Maria Silva',
    phone: '11987654321',
    acceptTerms: true,
    consentVersion: '2026-12-teste'
  }

  beforeAll(async () => {
    ds = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5434),
      username: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? 'postgres',
      database: dbName,
      entities: [
        CustomerTypeOrmEntity,
        CustomerPortfolioTypeOrmEntity,
        CustomerPortfolioCustomerTypeOrmEntity
      ],
      synchronize: false
    })
    await ds.initialize()
    repo = new CustomerTypeOrmRepository(
      ds.getRepository(CustomerTypeOrmEntity)
    )
    cpfService = new CustomerCpfService(
      new CpfHasher(randomBytes(32).toString('base64')),
      new LocalCpfVault(randomBytes(32).toString('base64')),
      repo
    )
  })

  afterAll(async () => {
    await ds?.destroy()
  })

  beforeEach(async () => {
    await ds.query('DELETE FROM sales')
    await ds.query('DELETE FROM customers')
    cognito = new FakeCognitoAdapter()
    portfolioHolders = new Map()
    service = new CustomerProfileService(
      repo,
      cpfService,
      cognito,
      { geocodeCep: async () => ({ lat: -23.55, lng: -46.63 }) },
      {
        countPortfoliosWithCustomer: async (id: string) =>
          portfolioHolders.get(id) ?? 0
      } as never
    )
  })

  it('cria o perfil, completa e lê de volta com os tipos do banco', async () => {
    const conta = await novaConta()
    await service.updateProfile(conta, body)
    const ativo = await service.updateProfile(conta, {
      cpf: CPF_A,
      cep: '01310-100',
      marketingConsent: true
    })
    expect(ativo).toMatchObject({
      status: 'ACTIVE',
      cpfMask: '***.***.***-25',
      cep: '01310100'
    })
    const linha = await repo.findByCognitoSub(conta.sub)
    expect(linha?.email).toBe(conta.email)
    expect(linha?.lat).toBe(-23.55)
    expect(linha?.marketingConsentAt).toBeInstanceOf(Date)
    const exportado = await service.exportData(conta)
    expect(exportado.profile.cpf).toBe('52998224725')
    // CPF nunca em claro nas colunas
    const [{ n }] = await ds.query(
      `SELECT COUNT(*)::int AS n FROM customers WHERE cpf_cipher LIKE '%52998224725%' OR cpf_mask LIKE '%52998224725%'`
    )
    expect(n).toBe(0)
  })

  it('CPF único: a segunda conta recebe o 409 genérico (hash com índice único)', async () => {
    const a = await novaConta()
    await service.updateProfile(a, { ...body, cpf: CPF_A })
    const b = await novaConta()
    await service.updateProfile(b, body)
    await expect(
      service.updateProfile(b, { cpf: CPF_A })
    ).rejects.toMatchObject({ status: 409 })
    // corrida: o índice único do banco também vira 409 (mesmo sem a checagem prévia)
    jest.spyOn(repo, 'findByCpfHash').mockResolvedValueOnce(null)
    await expect(
      service.updateProfile(b, { cpf: CPF_A })
    ).rejects.toMatchObject({ status: 409 })
    const doB = await repo.findByCognitoSub(b.sub)
    expect(doB?.cpfHash).toBeUndefined()
  })

  it('vínculo com cliente antiga: mesma linha, mesmo id, dados da cliente', async () => {
    const antigaId = randomUUID()
    const protegido = await cpfService.protect(CPF_B, antigaId)
    const antiga = await repo.create(
      new Customer(
        antigaId,
        new Name('Laura Antiga'),
        new PhoneNumber('11911112222'),
        {
          cpfHash: protegido.hash,
          cpfCipher: protegido.cipher,
          cpfMask: protegido.mask
        }
      )
    )
    const conta = await novaConta()
    const res = await service.updateProfile(conta, {
      ...body,
      name: 'Laura Nova',
      cpf: CPF_B,
      cep: '01310100'
    })
    expect(res.status).toBe('ACTIVE')
    const [{ n }] = await ds.query('SELECT COUNT(*)::int AS n FROM customers')
    expect(n).toBe(1)
    const linha = await repo.findById(antiga.id)
    expect(linha?.cognitoSub).toBe(conta.sub)
    expect(linha?.name.getValue()).toBe('Laura Nova')
    // a cifra nova está amarrada ao id da linha vinculada
    expect((await service.exportData(conta)).profile.cpf).toBe('11144477735')
  })

  it('anonimização preserva a venda: linha e vínculo ficam, dado pessoal some', async () => {
    const conta = await novaConta()
    await service.updateProfile(conta, { ...body, cpf: CPF_A, cep: '01310100' })
    const c = (await repo.findByCognitoSub(conta.sub)) as Customer
    await venda(c.id)

    await service.deleteAccount(conta)

    const [linha] = await ds.query('SELECT * FROM customers WHERE id = $1', [
      c.id
    ])
    expect(linha).toMatchObject({
      name: ANONYMIZED_NAME,
      status: 'DELETED',
      email: null,
      cep: null,
      lat: null,
      lng: null,
      cpf_hash: null,
      cpf_cipher: null,
      cpf_mask: null,
      cognito_sub: null,
      marketing_consent: false,
      marketing_consent_at: null,
      terms_accepted_at: null
    })
    const vendas = await ds.query(
      'SELECT customer_id FROM sales WHERE customer_id = $1',
      [c.id]
    )
    expect(vendas).toHaveLength(1)
    // a leitura do repositório não quebra nos VOs com a linha anonimizada
    expect((await repo.findById(c.id))?.name.getValue()).toBe(ANONYMIZED_NAME)
    expect(await cognito.adminGetUserBySub(conta.sub)).toBeNull()
    // o CPF volta a ficar livre
    const outra = await novaConta()
    await expect(
      service.updateProfile(outra, { ...body, cpf: CPF_A })
    ).resolves.toMatchObject({ hasProfile: true })
  })

  it('sem venda e sem carteira apaga a linha; com carteira (sem venda) anonimiza', async () => {
    const a = await novaConta()
    await service.updateProfile(a, body)
    const idA = (await repo.findByCognitoSub(a.sub))?.id as string
    await service.deleteAccount(a)
    expect(await repo.findById(idA as never)).toBeNull()

    const b = await novaConta()
    await service.updateProfile(b, body)
    const idB = (await repo.findByCognitoSub(b.sub))?.id as string
    portfolioHolders.set(idB, 1)
    await service.deleteAccount(b)
    expect((await repo.findById(idB as never))?.status).toBe('DELETED')
    // segundo DELETE: sem erro
    await expect(service.deleteAccount(b)).resolves.toBeUndefined()
  })

  it('anonimizadas não compartilham o telefone: marcador por linha, 00 + 11 dígitos, lido pelo VO', async () => {
    const ids: string[] = []
    for (let i = 0; i < 2; i++) {
      const conta = await novaConta()
      await service.updateProfile(conta, body)
      const c = (await repo.findByCognitoSub(conta.sub)) as Customer
      await venda(c.id)
      await service.deleteAccount(conta)
      ids.push(c.id)
    }
    const linhas = await ds.query(
      'SELECT phone FROM customers WHERE id = ANY($1)',
      [ids]
    )
    const fones = linhas.map((l: { phone: string }) => l.phone)
    expect(new Set(fones).size).toBe(2)
    for (const f of fones) expect(isAnonymizedPhone(f)).toBe(true)
    expect((await repo.findById(ids[0] as never))?.phone.getValue()).toBe(
      anonymizedPhoneFor(ids[0])
    )
  })

  it('grava a versão do aceite dos termos e a anonimização a limpa', async () => {
    const conta = await novaConta()
    await service.updateProfile(conta, body)
    const c = (await repo.findByCognitoSub(conta.sub)) as Customer
    const [{ terms_version }] = await ds.query(
      'SELECT terms_version FROM customers WHERE id = $1',
      [c.id]
    )
    expect(terms_version).toBe('2026-12-teste')
    expect((await service.exportData(conta)).consents.terms.version).toBe(
      '2026-12-teste'
    )
    await venda(c.id)
    await service.deleteAccount(conta)
    const [limpa] = await ds.query(
      'SELECT terms_version FROM customers WHERE id = $1',
      [c.id]
    )
    expect(limpa.terms_version).toBeNull()
  })

  it('FK de sales.customer_id: venda não aceita cliente inexistente e a cliente com venda não é apagada (RESTRICT)', async () => {
    await expect(venda(randomUUID())).rejects.toThrow(/FK_sales_customer/)
    const c = await repo.create(
      new Customer(
        randomUUID(),
        new Name('Ana Teste'),
        new PhoneNumber('11911112222')
      )
    )
    await venda(c.id)
    await expect(repo.delete(c.id)).rejects.toThrow(/FK_sales_customer/)
    expect(await repo.findById(c.id)).not.toBeNull()
  })

  it('hasSales vê venda de qualquer status', async () => {
    const c = await repo.create(
      new Customer(
        randomUUID(),
        new Name('Ana Teste'),
        new PhoneNumber('11911112222')
      )
    )
    expect(await repo.hasSales(c.id)).toBe(false)
    await venda(c.id)
    expect(await repo.hasSales(c.id)).toBe(true)
  })
})
