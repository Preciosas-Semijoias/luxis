import { describe, expect, it } from 'vitest'
import {
  buildWhatsappUrl,
  isPlaceholderWhatsapp,
  PLACEHOLDER_WHATSAPP
} from './whatsapp'

describe('buildWhatsappUrl', () => {
  it('monta https://wa.me/<numero> so com digitos', () => {
    expect(buildWhatsappUrl('5511999998888')).toBe(
      'https://wa.me/5511999998888'
    )
    expect(buildWhatsappUrl('+55 (11) 99999-8888')).toBe(
      'https://wa.me/5511999998888'
    )
  })

  it('devolve null para vazio, ausente ou numero invalido', () => {
    expect(buildWhatsappUrl('')).toBeNull()
    expect(buildWhatsappUrl(null)).toBeNull()
    expect(buildWhatsappUrl(undefined)).toBeNull()
    expect(buildWhatsappUrl('abc')).toBeNull()
    expect(buildWhatsappUrl('12345')).toBeNull()
    expect(buildWhatsappUrl('1'.repeat(16))).toBeNull()
  })

  it('anexa a mensagem codificada quando informada', () => {
    expect(buildWhatsappUrl('5511999998888', 'Olá, tudo bem?')).toBe(
      'https://wa.me/5511999998888?text=Ol%C3%A1%2C%20tudo%20bem%3F'
    )
  })

  it('o numero placeholder ainda gera um link funcional', () => {
    expect(PLACEHOLDER_WHATSAPP).toBe('5500000000000')
    expect(buildWhatsappUrl(PLACEHOLDER_WHATSAPP)).toBe(
      'https://wa.me/5500000000000'
    )
  })
})

describe('isPlaceholderWhatsapp', () => {
  it('reconhece o placeholder mesmo formatado', () => {
    expect(isPlaceholderWhatsapp('5500000000000')).toBe(true)
    expect(isPlaceholderWhatsapp('+55 00 00000-0000')).toBe(true)
    expect(isPlaceholderWhatsapp('5511999998888')).toBe(false)
    expect(isPlaceholderWhatsapp(null)).toBe(false)
  })
})
