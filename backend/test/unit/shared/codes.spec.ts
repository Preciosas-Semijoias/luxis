import {
  CATEGORY_CODE_SIZE,
  MODEL_CODE_SIZE,
  categoryCodeFor,
  modelCodeFor,
  normalizeCode
} from '@/shared/domain/codes'

const none = new Set<string>()

describe('sigla da categoria', () => {
  it.each([
    ['Braceletes', 'BRAC'],
    ['Brincos', 'BRIN'],
    ['Anéis', 'ANEI'],
    ['Óculos', 'OCUL'],
    ['Pin', 'PIN']
  ])('%s vira %s', (name, code) => {
    expect(categoryCodeFor(name, none)).toBe(code)
  })

  it('repetida ganha outra livre, do mesmo tamanho', () => {
    const code = categoryCodeFor('Brincos', new Set(['BRIN']))
    expect(code).toMatch(/^BRI[A-Z]$/)
    expect(code).not.toBe('BRIN')
  })
})

describe('sigla do modelo', () => {
  it.each([
    ['Brinco Dourado', 'Brincos', 'DOURA'],
    ['Brincos Coração Rubi', 'Brincos', 'CORRU'],
    ['BRACELETE TORCIDO', 'Braceletes', 'TORCI'],
    ['Anel Elos Prateado', 'Anéis', 'ELPRA'],
    ['Colar Ponto de Luz', 'Colares', 'PONLU'],
    ['Colar Medalha Nossa Senhora', 'Colares', 'MENOS'],
    ['Colar 18k', 'Colares', '18K'],
    // A primeira palavra só sai se for a categoria.
    ['Gargantilha Lua', 'Colares', 'GARLU'],
    ['Bracelete', 'Braceletes', 'BRACE']
  ])('%s (%s) vira %s', (name, category, code) => {
    expect(modelCodeFor(name, category, none)).toBe(code)
  })

  it('nomes parecidos se distinguem pelo final', () => {
    const first = modelCodeFor('Brinco Argola Dourado', 'Brincos', none)
    const second = modelCodeFor(
      'Brinco Argola Dourada',
      'Brincos',
      new Set([first])
    )
    expect([first, second]).toEqual(['ARGDO', 'ARGDA'])
  })

  it('sempre acha uma livre, mesmo com muitas repetidas', () => {
    const taken = new Set<string>()
    for (let i = 0; i < 60; i++) {
      const code = modelCodeFor('Anel Lua', 'Anéis', taken)
      expect(taken.has(code)).toBe(false)
      expect(code).toMatch(/^[A-Z0-9]{2,5}$/)
      taken.add(code)
    }
  })
})

describe('sigla digitada', () => {
  it('aceita como a pessoa quiser, só ajustando maiúscula e acento', () => {
    expect(normalizeCode(' epr ', MODEL_CODE_SIZE)).toBe('EPR')
    expect(normalizeCode('Avó1', MODEL_CODE_SIZE)).toBe('AVO1')
  })

  it.each(['A', 'ABCDEF', 'AB-C', 'A B', ''])('recusa "%s"', (code) => {
    expect(() => normalizeCode(code, MODEL_CODE_SIZE)).toThrow(
      /2 a 5 letras ou números/
    )
  })

  it('categoria pede ao menos 3, para não parecer o formato antigo', () => {
    expect(() => normalizeCode('AN', CATEGORY_CODE_SIZE)).toThrow(
      /3 a 4 letras ou números/
    )
    expect(categoryCodeFor('Pa', none).length).toBeGreaterThanOrEqual(3)
  })
})
