import { randomBytes } from 'crypto'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'

const chave = () => randomBytes(32).toString('base64')

describe('CpfHasher', () => {
  it('é estável para a mesma chave e entrada', () => {
    const k = chave()
    const a = new CpfHasher(k).hash('52998224725')
    expect(new CpfHasher(k).hash('52998224725')).toBe(a)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })

  it('depende da chave', () => {
    expect(new CpfHasher(chave()).hash('52998224725')).not.toBe(
      new CpfHasher(chave()).hash('52998224725')
    )
  })

  it('entradas diferentes dão hashes diferentes', () => {
    const h = new CpfHasher(chave())
    expect(h.hash('52998224725')).not.toBe(h.hash('52998224726'))
  })

  it('chave ausente ou curta dá erro claro no uso', () => {
    expect(() => new CpfHasher(undefined).hash('1')).toThrow(/CPF_HASH_KEY/)
    expect(() =>
      new CpfHasher(randomBytes(16).toString('base64')).hash('1')
    ).toThrow(/32 bytes/)
  })

  it('o erro de chave não vaza o valor da chave', () => {
    const curta = randomBytes(16).toString('base64')
    let erro: Error | undefined
    try {
      new CpfHasher(curta).hash('1')
    } catch (e) {
      erro = e as Error
    }
    expect(erro).toBeDefined()
    expect(erro?.message).not.toContain(curta)
  })

  it('equals compara em tempo constante e rejeita tamanhos diferentes', () => {
    const h = new CpfHasher(chave())
    const a = h.hash('52998224725')
    expect(h.equals(a, a)).toBe(true)
    expect(h.equals(a, h.hash('52998224726'))).toBe(false)
    expect(h.equals(a, 'abc')).toBe(false)
  })
})
