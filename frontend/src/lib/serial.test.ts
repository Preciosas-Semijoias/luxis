import { describe, expect, it } from 'vitest'
import { tagOf } from './serial'

describe('tagOf', () => {
  it('tira o lote do número de série', () => {
    expect(tagOf('1226B-BRAC-TORCI-004')).toBe('BRAC-TORCI-004')
    expect(tagOf('1226AA-BRAC-TORCI-1000')).toBe('BRAC-TORCI-1000')
  })

  it.each(['1226A-AN-SOL-001', 'N/A', ''])('mantém "%s"', (serial) => {
    expect(tagOf(serial)).toBe(serial)
  })
})
