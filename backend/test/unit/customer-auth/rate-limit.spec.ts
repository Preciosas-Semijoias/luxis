import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import { buildApp, Harness, PASS, uniqueEmail } from './harness'

describe('AuthRateLimiter', () => {
  afterEach(() => jest.useRealTimers())

  it('conta por chave e libera quando a janela passa', () => {
    jest.useFakeTimers({ now: 1_000_000 })
    const limiter = new AuthRateLimiter()
    for (let i = 0; i < 3; i++) {
      expect(limiter.consume('k', 3, 60_000).allowed).toBe(true)
    }
    const blocked = limiter.consume('k', 3, 60_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSec).toBe(60)
    jest.advanceTimersByTime(61_000)
    expect(limiter.consume('k', 3, 60_000).allowed).toBe(true)
  })

  it('a chave não guarda o e-mail em claro', () => {
    const limiter = new AuthRateLimiter()
    const key = limiter.key('login', '10.0.0.1', ' Maria@Example.com ')
    expect(key).not.toContain('maria')
    expect(key).not.toContain('10.0.0.1')
    expect(limiter.key('login', '10.0.0.1', 'maria@example.com')).toBe(key)
    expect(limiter.key('login', '10.0.0.2', 'maria@example.com')).not.toBe(key)
    limiter.consume(key, 1, 1000)
    expect(JSON.stringify([...limiter.debugKeys()])).not.toContain('maria')
  })

  it('limita a memória: descarta expiradas e nunca passa do teto', () => {
    jest.useFakeTimers({ now: 0 })
    const limiter = new AuthRateLimiter(100)
    for (let i = 0; i < 500; i++) limiter.consume(`k${i}`, 1, 1000)
    expect(limiter.size()).toBeLessThanOrEqual(100)
  })
})

describe('customer-auth: limites de taxa nas rotas', () => {
  let h: Harness
  beforeEach(async () => {
    h = await buildApp()
  })
  afterEach(() => h.app.close())

  it('sign-up: 5 por e-mail por hora; a 6ª dá 429 com Retry-After', async () => {
    const email = uniqueEmail()
    for (let i = 0; i < 5; i++) {
      const r = await h.post('sign-up', { email, password: PASS })
      expect(r.statusCode).toBe(202)
    }
    const r = await h.post('sign-up', { email, password: PASS })
    expect(r.statusCode).toBe(429)
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0)
    expect(r.body).not.toContain(email)
    // outro e-mail não é afetado
    const other = await h.post('sign-up', {
      email: uniqueEmail(),
      password: PASS
    })
    expect(other.statusCode).toBe(202)
  })

  it('forgot-password e resend-code: 5 por e-mail por hora', async () => {
    for (const route of ['forgot-password', 'resend-code']) {
      const email = uniqueEmail()
      for (let i = 0; i < 5; i++) {
        expect((await h.post(route, { email })).statusCode).toBe(202)
      }
      const r = await h.post(route, { email })
      expect(r.statusCode).toBe(429)
      expect(r.headers['retry-after']).toBeDefined()
    }
  })

  it('o limite por e-mail ignora caixa e espaços (não dá para driblar variando)', async () => {
    const email = uniqueEmail()
    for (let i = 0; i < 5; i++) await h.post('forgot-password', { email })
    const r = await h.post('forgot-password', {
      email: ` ${email.toUpperCase()}`
    })
    expect(r.statusCode).toBe(429)
  })

  it('login: 10 tentativas em 15 min por e-mail+IP; a 11ª dá 429, igual para conta existente ou não', async () => {
    const email = uniqueEmail()
    for (let i = 0; i < 10; i++) {
      expect(
        (await h.post('login', { email, password: 'errada1A' })).statusCode
      ).toBe(401)
    }
    const r = await h.post('login', { email, password: 'errada1A' })
    expect(r.statusCode).toBe(429)
    expect(r.headers['retry-after']).toBeDefined()
  })

  it('login: o e-mail com tentativas estouradas não bloqueia outro IP... mas há teto por e-mail (30)', async () => {
    const email = uniqueEmail()
    let blockedAt = 0
    for (let i = 1; i <= 40 && !blockedAt; i++) {
      const r = await h.post(
        'login',
        { email, password: 'errada1A' },
        { 'x-forwarded-for': `10.0.${Math.floor(i / 250)}.${i % 250}` }
      )
      if (r.statusCode === 429) blockedAt = i
    }
    expect(blockedAt).toBe(31)
  })

  it('confirm e reset-password: 10 por 15 min; a 11ª dá 429', async () => {
    for (const [route, extra] of [
      ['confirm', { code: '654321' }],
      ['reset-password', { code: '654321', newPassword: PASS }]
    ] as const) {
      const email = uniqueEmail()
      for (let i = 0; i < 10; i++) {
        expect((await h.post(route, { email, ...extra })).statusCode).toBe(400)
      }
      expect((await h.post(route, { email, ...extra })).statusCode).toBe(429)
    }
  })

  it('por IP (@Throttle): login estoura em 30 tentativas mesmo trocando o e-mail', async () => {
    let status = 0
    let n = 0
    while (status !== 429 && n < 60) {
      n++
      status = (
        await h.post('login', { email: uniqueEmail(), password: 'errada1A' })
      ).statusCode
    }
    expect(status).toBe(429)
    expect(n).toBe(31)
  })
})
