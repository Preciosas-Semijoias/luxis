import {
  SerialNumber,
  batchCodeOf,
  tagOf
} from '@/modules/product/domain/value-objects/serial-number.vo'

describe('SerialNumber', () => {
  it('é a tag com o lote na frente', () => {
    const serial = SerialNumber.compose('1226B', 'BRAC', 'TORCI', 4)
    expect(serial.getValue()).toBe('1226B-BRAC-TORCI-004')
    expect(tagOf(serial.getValue())).toBe('BRAC-TORCI-004')
  })

  it('passa de 999 e continua aceitando o formato antigo', () => {
    expect(
      SerialNumber.compose('1226B', 'BRAC', 'TORCI', 1000).getValue()
    ).toBe('1226B-BRAC-TORCI-1000')
    expect(new SerialNumber('1226A-AN-SOL-001').getValue()).toBe(
      '1226A-AN-SOL-001'
    )
  })

  it('peça do formato antigo é lida pela série inteira: sem o lote, repetiria', () => {
    expect(tagOf('1226A-AN-SOL-001')).toBe('1226A-AN-SOL-001')
  })

  it('texto fora do formato não vira tag cortada', () => {
    expect(tagOf('SEM-FORMATO')).toBe('SEM-FORMATO')
  })

  it.each([
    [0, '1226A'],
    [25, '1226Z'],
    [26, '1226AA'],
    [27, '1226AB']
  ])('lote de índice %i é %s', (index, code) => {
    expect(batchCodeOf(new Date(2026, 11, 10), index)).toBe(code)
  })
})
