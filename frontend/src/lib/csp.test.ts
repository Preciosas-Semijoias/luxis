// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllEnvs())

/** A política só existe em produção, onde nenhum outro teste passa. */
async function productionCsp(): Promise<Record<string, string[]>> {
  vi.stubEnv('NODE_ENV', 'production')
  vi.resetModules()
  const config = (await import('../../next.config')).default
  const [all] = await config.headers!()
  const csp = all.headers.find((h) => h.key === 'Content-Security-Policy')!
  return Object.fromEntries(
    csp.value.split(';').map((part) => {
      const [name, ...values] = part.trim().split(' ')
      return [name, values]
    })
  )
}

describe('CSP do painel em produção', () => {
  it('deixa o gerador de PDF compilar WebAssembly e mostrar a prévia', async () => {
    const csp = await productionCsp()
    expect(csp['script-src']).toContain("'wasm-unsafe-eval'")
    expect(csp['script-src']).not.toContain("'unsafe-eval'")
    expect(csp['frame-src']).toEqual(["'self'", 'blob:'])
    // o react-pdf busca as fontes e o wasm embutidos como data:/blob:
    expect(csp['connect-src']).toEqual(
      expect.arrayContaining(['data:', 'blob:'])
    )
  })
})
