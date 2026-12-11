import { randomBytes, randomUUID, UUID } from 'crypto'
import * as fs from 'fs'
import * as path from 'path'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerCpfService } from '@/modules/customer/application/services/customer-cpf.service'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { Email } from '@/modules/customer/domain/value-objects/email.vo'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'
import { LocalCpfVault } from '@/shared/infra/crypto/local-cpf-vault'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'

const CPF = '529.982.247-25'
const chave = () => randomBytes(32).toString('base64')

function setup() {
  const hasher = new CpfHasher(chave())
  const vault = new LocalCpfVault(chave())
  const store = new Map<string, Customer>()
  const repo = {
    updateCpfCipher: jest.fn(async (id: UUID, cipher: string) => {
      const c = store.get(id)
      if (c) c.cpfCipher = cipher
    }),
    findAll: jest.fn(async () => [...store.values()]),
    findById: jest.fn(async (id: UUID) => store.get(id) ?? null),
    findByCpfHash: jest.fn(async (hash: string) => {
      for (const c of store.values()) if (c.cpfHash === hash) return c
      return null
    })
  }
  const service = new CustomerCpfService(hasher, vault, repo as never)
  return { service, repo, store, hasher, vault }
}

const novoCliente = (extra = {}) =>
  new Customer(
    randomUUID(),
    new Name('Maria Teste'),
    new PhoneNumber('11987654321'),
    extra
  )

describe('CustomerCpfService', () => {
  it('protect devolve hash, cifra e máscara (nunca o CPF)', async () => {
    const { service, hasher, vault } = setup()
    const id = randomUUID()
    const p = await service.protect(CPF, id)
    expect(p.hash).toBe(hasher.hash('52998224725'))
    expect(p.mask).toBe('***.***.***-25')
    expect(await vault.decrypt(p.cipher, id)).toBe('52998224725')
    expect(JSON.stringify(p)).not.toContain('52998224725')
  })

  it('protect rejeita CPF inválido', async () => {
    const { service } = setup()
    await expect(service.protect('11111111111', randomUUID())).rejects.toThrow()
  })

  it('isTaken: livre, ocupado, e ocupado pelo próprio (exceptCustomerId)', async () => {
    const { service, store } = setup()
    expect(await service.isTaken(CPF)).toBe(false)
    const donoId = randomUUID()
    const p = await service.protect(CPF, donoId)
    const dono = novoCliente({
      cpfHash: p.hash,
      cpfCipher: p.cipher,
      cpfMask: p.mask
    })
    store.set(dono.id, dono)
    expect(await service.isTaken(CPF)).toBe(true)
    expect(await service.isTaken('529.982.247-25', dono.id)).toBe(false)
    expect(await service.isTaken(CPF, randomUUID())).toBe(true)
  })

  it('decryptOwnCpf devolve o CPF da cliente (uso exclusivo da exportação 2.5)', async () => {
    const { service, store, repo } = setup()
    const c = novoCliente()
    const p = await service.protect(CPF, c.id)
    c.cpfHash = p.hash
    c.cpfCipher = p.cipher
    store.set(c.id, c)
    expect(await service.decryptOwnCpf(c.id)).toBe('52998224725')
    expect(repo.updateCpfCipher).not.toHaveBeenCalled()
  })

  it('cifra de uma cliente copiada para outra linha não decifra', async () => {
    const { service, store } = setup()
    const a = novoCliente()
    const b = novoCliente()
    const p = await service.protect(CPF, a.id)
    b.cpfCipher = p.cipher
    store.set(b.id, b)
    await expect(service.decryptOwnCpf(b.id)).rejects.toThrow()
  })

  it('cifra de formato antigo (v1:) é lida e re-cifrada com o id (v2:)', async () => {
    const { service, store, repo, vault } = setup()
    const { gcmEncrypt, parseKey32 } = await import(
      '@/shared/infra/crypto/key.util'
    )
    const chaveVault = (vault as unknown as { keyBase64: string }).keyBase64
    const c = novoCliente()
    c.cpfCipher = `v1:${gcmEncrypt(parseKey32(chaveVault, 'k'), '52998224725').toString('base64')}`
    store.set(c.id, c)
    expect(await service.decryptOwnCpf(c.id)).toBe('52998224725')
    expect(repo.updateCpfCipher).toHaveBeenCalledTimes(1)
    expect(c.cpfCipher?.startsWith('v2:')).toBe(true)
    expect(await service.decryptOwnCpf(c.id)).toBe('52998224725')
    expect(repo.updateCpfCipher).toHaveBeenCalledTimes(1)
  })

  it('upgradeLegacyCiphers migra só as de formato antigo e devolve a contagem', async () => {
    const { service, store, vault } = setup()
    const { gcmEncrypt, parseKey32 } = await import(
      '@/shared/infra/crypto/key.util'
    )
    const chaveVault = (vault as unknown as { keyBase64: string }).keyBase64
    const velho = novoCliente()
    velho.cpfCipher = `v1:${gcmEncrypt(parseKey32(chaveVault, 'k'), '52998224725').toString('base64')}`
    const novo = novoCliente()
    novo.cpfCipher = (await service.protect(CPF, novo.id)).cipher
    store.set(velho.id, velho)
    store.set(novo.id, novo)
    expect(await service.upgradeLegacyCiphers()).toBe(1)
    expect(velho.cpfCipher?.startsWith('v2:')).toBe(true)
    expect(await service.upgradeLegacyCiphers()).toBe(0)
  })

  it('decryptOwnCpf devolve null sem CPF cadastrado e 404 sem cliente', async () => {
    const { service, store } = setup()
    const c = novoCliente()
    store.set(c.id, c)
    expect(await service.decryptOwnCpf(c.id)).toBeNull()
    await expect(service.decryptOwnCpf(randomUUID())).rejects.toThrow(
      /not found/i
    )
  })
})

describe('Customer: novos campos e vazamento', () => {
  it('construtor antigo (id, nome, telefone) continua válido, com padrões', () => {
    const c = novoCliente()
    expect(c.status).toBe(CustomerStatus.LEGACY)
    expect(c.marketingConsent).toBe(false)
    expect(c.email).toBeUndefined()
  })

  it('JSON nunca contém cpf_hash, cpf_cipher, cognito_sub, lat/lng nem CEP', () => {
    const c = novoCliente({
      email: new Email('Maria@Exemplo.com'),
      cpfHash: 'a'.repeat(64),
      cpfCipher: 'v1:segredo',
      cpfMask: '***.***.***-25',
      cognitoSub: 'sub-123',
      cep: '01310100',
      lat: -23.56,
      lng: -46.65,
      status: CustomerStatus.ACTIVE
    })
    const json = JSON.stringify({
      ...c,
      purchaseCount: 1
    })
    for (const proibido of [
      'a'.repeat(64),
      'v1:segredo',
      'sub-123',
      '01310100',
      '-23.56',
      '-46.65',
      'cpfHash',
      'cpfCipher',
      'cognitoSub',
      'lat',
      'lng'
    ])
      expect(json).not.toContain(proibido)
    const out = JSON.parse(JSON.stringify(c))
    expect(out.cpfMask).toBe('***.***.***-25')
    expect(out.status).toBe('ACTIVE')
    expect(out.email).toBe('maria@exemplo.com')
    // os campos internos continuam acessíveis ao código
    expect(c.cpfHash).toBe('a'.repeat(64))
  })

  it('Object.assign (página) preserva os agregados e continua sem vazar', () => {
    const c = novoCliente({ cpfCipher: 'v1:segredo', cpfHash: 'h' })
    const item = Object.assign(c, { purchaseCount: 2 })
    const json = JSON.stringify(item)
    expect(json).toContain('purchaseCount')
    expect(json).not.toContain('segredo')
  })

  it('withContact preserva os campos da conta ao atualizar nome/telefone', () => {
    const c = novoCliente({ cpfHash: 'h', cpfCipher: 'c', cognitoSub: 's' })
    const n = c.withContact(
      new Name('Outro Nome'),
      new PhoneNumber('11911112222')
    )
    expect(n.id).toBe(c.id)
    expect(n.name.getValue()).toBe('Outro Nome')
    expect(n.cpfHash).toBe('h')
    expect(n.cpfCipher).toBe('c')
    expect(n.cognitoSub).toBe('s')
  })
})

describe('Guarda: só o CustomerCpfService decifra CPF', () => {
  const SRC = path.resolve(__dirname, '../../../src')
  const PERMITIDOS = [
    'modules/customer/application/services/customer-cpf.service.ts',
    // implementações da porta (definem o método decrypt)
    'shared/infra/crypto/'
  ]
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name)
      return e.isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []
    })

  it('nenhum outro arquivo chama vault.decrypt', () => {
    const infratores = walk(SRC)
      .filter((f) => {
        const rel = path.relative(SRC, f).split(path.sep).join('/')
        return !PERMITIDOS.some((p) => rel.startsWith(p))
      })
      .filter((f) =>
        /[vV]ault\s*\.\s*decrypt\s*\(/.test(fs.readFileSync(f, 'utf8'))
      )
      .map((f) => path.relative(SRC, f))
    expect(infratores).toEqual([])
  })

  it('nenhum outro arquivo injeta o CpfVault', () => {
    const infratores = walk(SRC)
      .filter((f) => {
        const rel = path.relative(SRC, f).split(path.sep).join('/')
        return !PERMITIDOS.some((p) => rel.startsWith(p))
      })
      .filter((f) =>
        /\bCPF_VAULT\b|\bCpfVault\b/.test(fs.readFileSync(f, 'utf8'))
      )
      .map((f) => path.relative(SRC, f))
    // o módulo do cliente só registra o provider; nenhum use case o recebe.
    // O seed de contas (só dev) recebe o cofre para cifrar os CPFs de exemplo.
    expect(infratores.sort()).toEqual([
      'modules/customer/customer.module.ts',
      'shared/infra/database/seeds/accounts.seed.ts'
    ])
  })

  it('o serviço chama decrypt em um único lugar (decryptOwnCpf)', () => {
    const src = fs.readFileSync(path.join(SRC, PERMITIDOS[0]), 'utf8')
    expect(src.match(/vault\.decrypt\(/g)).toHaveLength(1)
  })
})
