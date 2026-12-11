import { afterEach, describe, expect, it, vi } from 'vitest'
import { absoluteUrl, getSiteUrl } from './site-url'

afterEach(() => vi.unstubAllEnvs())

describe('getSiteUrl', () => {
  it('usa localhost:3002 por padrao', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '')
    expect(getSiteUrl()).toBe('http://localhost:3002')
  })
  it('remove barras finais', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://exemplo.com.br//')
    expect(getSiteUrl()).toBe('https://exemplo.com.br')
  })
  it('ignora valor que nao e URL http(s)', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'javascript:alert(1)')
    expect(getSiteUrl()).toBe('http://localhost:3002')
  })
})

describe('absoluteUrl', () => {
  it('junta base e caminho', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://exemplo.com.br')
    expect(absoluteUrl('/catalogo')).toBe('https://exemplo.com.br/catalogo')
    expect(absoluteUrl('')).toBe('https://exemplo.com.br')
  })
})
