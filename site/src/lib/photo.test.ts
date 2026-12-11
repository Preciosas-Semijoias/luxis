import { describe, expect, it } from 'vitest'
import { photoObjectPosition } from './photo'

describe('photoObjectPosition', () => {
  it('usa o foco da imagem', () => {
    expect(photoObjectPosition({ focusX: 20, focusY: 80 })).toBe('20% 80%')
  })
  it('foco ausente, nulo ou fora da faixa cai no centro ou limita', () => {
    expect(photoObjectPosition(undefined)).toBe('50% 50%')
    expect(photoObjectPosition({ focusX: null })).toBe('50% 50%')
    expect(photoObjectPosition({ focusX: 150, focusY: -5 })).toBe('100% 0%')
  })
})
