import { buildWaUrl } from '@/modules/order/domain/services/order-whatsapp'

const textOf = (url: string) => decodeURIComponent(url.split('?text=')[1])

describe('buildWaUrl (carrinho)', () => {
  it('o texto tem o código e "2x Brinco Pérola"', () => {
    const url = buildWaUrl(
      '5511987654321',
      [{ name: 'Brinco Pérola', quantity: 2 }],
      'AB23CD'
    )
    expect(url.startsWith('https://wa.me/5511987654321?text=')).toBe(true)
    const text = textOf(url)
    expect(text).toContain('AB23CD')
    expect(text).toContain('2x Brinco Pérola')
  })

  it('não contém "R$" nem dígitos além do código e das quantidades', () => {
    const text = textOf(
      buildWaUrl(
        '5511987654321',
        [
          { name: 'Brinco Pérola', quantity: 2 },
          { name: 'Anel Lua', quantity: 3 }
        ],
        'AB23CD'
      )
    )
    expect(text).not.toContain('R$')
    const digits = text.replace('AB23CD', '').replace(/\d+x /g, '')
    expect(digits).not.toMatch(/\d/)
  })

  it('mais de 5 itens vira "e mais N"', () => {
    const lines = Array.from({ length: 8 }, (_, i) => ({
      name: `Peça ${String.fromCharCode(65 + i)}`,
      quantity: 1
    }))
    const text = textOf(buildWaUrl('5511987654321', lines, 'AB23CD'))
    expect(text).toContain('1x Peça E')
    expect(text).not.toContain('Peça F')
    expect(text).toContain('e mais 3')
  })

  it('nomes são codificados na URL', () => {
    const url = buildWaUrl(
      '5511987654321',
      [{ name: 'Brinco Ouro & Pérola', quantity: 1 }],
      'AB23CD'
    )
    expect(url.split('?')).toHaveLength(2)
    expect(url).not.toContain(' ')
    expect(url).not.toContain('&Pérola')
    expect(url).toContain(encodeURIComponent('Ouro & Pérola'))
  })

  it('duas linhas do mesmo modelo viram uma só com a soma', () => {
    const text = textOf(
      buildWaUrl(
        '5511987654321',
        [
          { name: 'Brinco Pérola', quantity: 2, modelId: 'm1' },
          { name: 'Anel Lua', quantity: 1, modelId: 'm2' },
          { name: 'Brinco Pérola', quantity: 3, modelId: 'm1' }
        ],
        'AB23CD'
      )
    )
    expect(text).toContain('5x Brinco Pérola')
    expect(text.match(/Brinco Pérola/g)).toHaveLength(1)
    expect(text).toContain('1x Anel Lua')
  })
})
