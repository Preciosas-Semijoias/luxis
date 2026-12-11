import {
  ORDER_SEARCH_MAX_LENGTH,
  toLikePattern
} from '@/modules/order/domain/services/order-search'

describe('toLikePattern', () => {
  it('vazio, só espaços ou ausente: sem filtro', () => {
    expect(toLikePattern(undefined)).toBeNull()
    expect(toLikePattern('')).toBeNull()
    expect(toLikePattern('   ')).toBeNull()
  })

  it('apara e envolve em %...%', () => {
    expect(toLikePattern('  brinco ')).toBe('%brinco%')
  })

  it('escapa %, _ e a barra invertida (viram literais)', () => {
    expect(toLikePattern('50%_a\\b')).toBe('%50\\%\\_a\\\\b%')
  })

  it('apóstrofo e comentário SQL não recebem tratamento especial (vão por parâmetro)', () => {
    expect(toLikePattern("x'--")).toBe("%x'--%")
  })

  it('corta no máximo de caracteres', () => {
    const p = toLikePattern('a'.repeat(200)) as string
    expect(p).toBe(`%${'a'.repeat(ORDER_SEARCH_MAX_LENGTH)}%`)
  })
})
