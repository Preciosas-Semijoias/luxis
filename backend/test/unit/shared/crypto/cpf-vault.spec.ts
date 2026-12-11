import { randomBytes } from 'crypto'
import { LocalCpfVault } from '@/shared/infra/crypto/local-cpf-vault'
import { KmsCpfVault } from '@/shared/infra/crypto/kms-cpf-vault'
import {
  createCpfVault,
  LazyCpfVault
} from '@/shared/infra/crypto/cpf-vault.factory'

const chave = () => randomBytes(32).toString('base64')
const CPF = '52998224725'
const ID = '11111111-1111-4111-8111-111111111111'
const OUTRO = '22222222-2222-4222-8222-222222222222'

describe('LocalCpfVault', () => {
  it('round-trip', async () => {
    const v = new LocalCpfVault(chave())
    expect(await v.decrypt(await v.encrypt(CPF, ID), ID)).toBe(CPF)
  })

  it('formato versionado v2: e sem o CPF em claro', async () => {
    const c = await new LocalCpfVault(chave()).encrypt(CPF, ID)
    expect(c.startsWith('v2:')).toBe(true)
    expect(c).not.toContain(CPF)
    // iv(12) + tag(16) + ct(11)
    expect(Buffer.from(c.slice(3), 'base64').length).toBe(12 + 16 + 11)
  })

  it('IV diferente a cada chamada', async () => {
    const v = new LocalCpfVault(chave())
    expect(await v.encrypt(CPF, ID)).not.toBe(await v.encrypt(CPF, ID))
  })

  it('adulteração é detectada', async () => {
    const v = new LocalCpfVault(chave())
    const raw = Buffer.from((await v.encrypt(CPF, ID)).slice(3), 'base64')
    raw[raw.length - 1] ^= 1
    await expect(
      v.decrypt(`v2:${raw.toString('base64')}`, ID)
    ).rejects.toThrow()
  })

  it('chave errada não decifra', async () => {
    const c = await new LocalCpfVault(chave()).encrypt(CPF, ID)
    await expect(new LocalCpfVault(chave()).decrypt(c, ID)).rejects.toThrow()
  })

  it('versão desconhecida é rejeitada', async () => {
    await expect(
      new LocalCpfVault(chave()).decrypt('v9:xx', ID)
    ).rejects.toThrow(/formato/i)
  })

  it('chave ausente/curta dá erro claro', async () => {
    await expect(new LocalCpfVault(undefined).encrypt(CPF, ID)).rejects.toThrow(
      /CPF_VAULT_KEY/
    )
    await expect(
      new LocalCpfVault(randomBytes(8).toString('base64')).encrypt(CPF, ID)
    ).rejects.toThrow(/32 bytes/)
  })
})

/** KMS simulado: "cifra" a chave de dados com XOR de uma chave mestra. */
function fakeKms(opts: { enforceContext?: boolean } = {}) {
  const master = randomBytes(32)
  const xor = (b: Uint8Array) => Buffer.from(b.map((x, i) => x ^ master[i]))
  const calls: { name: string; input: any }[] = []
  const ctxOf = new Map<string, string>() // chave cifrada -> contexto usado
  const client = {
    send: jest.fn(async (cmd: any) => {
      const name = cmd.constructor.name
      calls.push({ name, input: cmd.input })
      if (name === 'GenerateDataKeyCommand') {
        const pt = randomBytes(32)
        const blob = xor(pt)
        ctxOf.set(
          blob.toString('hex'),
          JSON.stringify(cmd.input.EncryptionContext)
        )
        return { Plaintext: pt, CiphertextBlob: blob }
      }
      if (name === 'DecryptCommand') {
        const blob = Buffer.from(cmd.input.CiphertextBlob).toString('hex')
        if (
          opts.enforceContext &&
          ctxOf.get(blob) !== JSON.stringify(cmd.input.EncryptionContext)
        ) {
          throw new Error('InvalidCiphertextException')
        }
        return { Plaintext: xor(cmd.input.CiphertextBlob) }
      }
      throw new Error('comando inesperado')
    })
  }
  return { client, calls }
}

describe('LocalCpfVault: id da cliente no contexto (lacuna 15)', () => {
  it('cifra copiada para outra cliente não decifra', async () => {
    const v = new LocalCpfVault(chave())
    const c = await v.encrypt(CPF, ID)
    await expect(v.decrypt(c, OUTRO)).rejects.toThrow()
  })

  it('formato antigo v1: (sem id) ainda é lido, para qualquer id', async () => {
    const k = chave()
    const { gcmEncrypt, parseKey32 } = await import(
      '@/shared/infra/crypto/key.util'
    )
    const legado = `v1:${gcmEncrypt(parseKey32(k, 'k'), CPF).toString('base64')}`
    expect(await new LocalCpfVault(k).decrypt(legado, ID)).toBe(CPF)
  })
})

describe('KmsCpfVault', () => {
  it('round-trip com envelope e formato v2k:', async () => {
    const { client, calls } = fakeKms()
    const v = new KmsCpfVault('alias/preciosas-cpf', client as never)
    const c = await v.encrypt(CPF, ID)
    expect(c.startsWith('v2k:')).toBe(true)
    expect(c).not.toContain(CPF)
    expect(await v.decrypt(c, ID)).toBe(CPF)
    expect(calls[0].name).toBe('GenerateDataKeyCommand')
    expect(calls[0].input.KeyId).toBe('alias/preciosas-cpf')
    expect(calls[0].input.KeySpec).toBe('AES_256')
    expect(calls[1].name).toBe('DecryptCommand')
    expect(calls[0].input.EncryptionContext).toEqual({
      purpose: 'preciosas-cpf',
      customer_id: ID
    })
    expect(calls[1].input.EncryptionContext).toEqual(
      calls[0].input.EncryptionContext
    )
  })

  it('cifra copiada para outra cliente não decifra (contexto diferente)', async () => {
    const { client } = fakeKms({ enforceContext: true })
    const v = new KmsCpfVault('alias/preciosas-cpf', client as never)
    const c = await v.encrypt(CPF, ID)
    await expect(v.decrypt(c, OUTRO)).rejects.toThrow()
  })

  it('formato antigo v1k: usa o contexto antigo (só purpose) e ainda é lido', async () => {
    const { client, calls } = fakeKms({ enforceContext: true })
    const { gcmEncrypt } = await import('@/shared/infra/crypto/key.util')
    const out = await client.send({
      constructor: { name: 'GenerateDataKeyCommand' },
      input: { EncryptionContext: { purpose: 'preciosas-cpf' } }
    } as never)
    const wrapped = Buffer.from(out.CiphertextBlob as Uint8Array)
    const len = Buffer.alloc(2)
    len.writeUInt16BE(wrapped.length)
    // reaproveita a chave de dados do KMS simulado para montar a cifra antiga
    const legado = `v1k:${Buffer.concat([len, wrapped, gcmEncrypt(Buffer.from(out.Plaintext as Uint8Array), CPF)]).toString('base64')}`
    const v = new KmsCpfVault('alias/preciosas-cpf', client as never)
    expect(await v.decrypt(legado, ID)).toBe(CPF)
    expect(calls.at(-1)?.input.EncryptionContext).toEqual({
      purpose: 'preciosas-cpf'
    })
  })

  it('chave de dados nova a cada cifra', async () => {
    const { client } = fakeKms()
    const v = new KmsCpfVault('alias/preciosas-cpf', client as never)
    expect(await v.encrypt(CPF, ID)).not.toBe(await v.encrypt(CPF, ID))
  })

  it('adulteração do payload é detectada', async () => {
    const { client } = fakeKms()
    const v = new KmsCpfVault('alias/preciosas-cpf', client as never)
    const raw = Buffer.from((await v.encrypt(CPF, ID)).slice(4), 'base64')
    raw[raw.length - 1] ^= 1
    await expect(
      v.decrypt(`v2k:${raw.toString('base64')}`, ID)
    ).rejects.toThrow()
  })

  it('sem CPF_KMS_KEY_ID dá erro claro', async () => {
    const { client } = fakeKms()
    await expect(
      new KmsCpfVault(undefined, client as never).encrypt(CPF, ID)
    ).rejects.toThrow(/CPF_KMS_KEY_ID/)
  })

  it('formato inválido é rejeitado', async () => {
    const { client } = fakeKms()
    await expect(
      new KmsCpfVault('alias/x', client as never).decrypt('v1:xx', ID)
    ).rejects.toThrow(/formato/i)
  })
})

describe('createCpfVault / seleção do provedor', () => {
  const base = { vaultKey: chave(), kmsKeyId: undefined, region: 'us-east-2' }

  it('padrão local fora de produção', () => {
    const v = createCpfVault({
      ...base,
      provider: undefined,
      isProduction: false
    })
    expect(v).toBeInstanceOf(LocalCpfVault)
  })

  it('em produção sem provedor configurado: erro claro, nunca local', () => {
    expect(() =>
      createCpfVault({ ...base, provider: undefined, isProduction: true })
    ).toThrow(/CPF_VAULT_PROVIDER/)
  })

  it('em produção com local explícito é permitido (decisão consciente)', () => {
    expect(
      createCpfVault({ ...base, provider: 'local', isProduction: true })
    ).toBeInstanceOf(LocalCpfVault)
  })

  it('kms exige CPF_KMS_KEY_ID', () => {
    expect(() =>
      createCpfVault({ ...base, provider: 'kms', isProduction: true })
    ).toThrow(/CPF_KMS_KEY_ID/)
    expect(
      createCpfVault({
        ...base,
        provider: 'kms',
        kmsKeyId: 'alias/preciosas-cpf',
        isProduction: true
      })
    ).toBeInstanceOf(KmsCpfVault)
  })

  it('provedor desconhecido é rejeitado', () => {
    expect(() =>
      createCpfVault({ ...base, provider: 'xyz', isProduction: false })
    ).toThrow(/CPF_VAULT_PROVIDER/)
  })

  it('LazyCpfVault só resolve no uso (o arranque não quebra)', async () => {
    const lazy = new LazyCpfVault(() =>
      createCpfVault({ ...base, provider: undefined, isProduction: true })
    )
    await expect(lazy.encrypt(CPF, ID)).rejects.toThrow(/CPF_VAULT_PROVIDER/)
  })
})
