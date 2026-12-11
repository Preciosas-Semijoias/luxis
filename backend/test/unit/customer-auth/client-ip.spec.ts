import { buildApp, Harness, PASS } from './harness'

const SECRET = 'segredo-sintetico-do-proxy'

// Limite por IP + e-mail do login (10 por 15 min): serve de sonda do IP usado.
const loginAs = (h: Harness, headers: Record<string, string>) =>
  h.post(
    'login',
    { email: 'sonda@example.com', password: PASS },
    { 'x-forwarded-for': '9.9.9.9', ...headers }
  )

const burn = async (h: Harness, headers: Record<string, string>) => {
  for (let i = 0; i < 10; i++) await loginAs(h, headers)
}

describe('IP do cliente nos limites das rotas de auth', () => {
  describe('com SITE_PROXY_SECRET configurado', () => {
    let h: Harness
    beforeEach(async () => {
      h = await buildApp({ proxySecret: SECRET })
    })
    afterEach(() => h.app.close())

    it('clientes diferentes atrás do mesmo proxy têm limites separados', async () => {
      const a = {
        'x-preciosas-proxy-secret': SECRET,
        'x-preciosas-client-ip': '1.1.1.1'
      }
      const b = {
        'x-preciosas-proxy-secret': SECRET,
        'x-preciosas-client-ip': '2.2.2.2'
      }
      await burn(h, a)
      expect((await loginAs(h, a)).statusCode).toBe(429)
      expect((await loginAs(h, b)).statusCode).toBe(401)
    })

    it('segredo errado: o x-preciosas-client-ip é ignorado (não dá para fugir do limite)', async () => {
      const forged = (ip: string) => ({
        'x-preciosas-proxy-secret': 'errado',
        'x-preciosas-client-ip': ip
      })
      await burn(h, forged('1.1.1.1'))
      // mudar o IP "informado" não ajuda: vale o IP real da conexão
      expect((await loginAs(h, forged('3.3.3.3'))).statusCode).toBe(429)
      expect((await loginAs(h, {})).statusCode).toBe(429)
    })
  })

  describe('sem SITE_PROXY_SECRET', () => {
    let h: Harness
    beforeEach(async () => {
      h = await buildApp()
    })
    afterEach(() => h.app.close())

    it('o recurso fica desligado: cabeçalhos do cliente nunca contam', async () => {
      const spoof = (ip: string) => ({
        'x-preciosas-proxy-secret': SECRET,
        'x-preciosas-client-ip': ip
      })
      await burn(h, spoof('1.1.1.1'))
      expect((await loginAs(h, spoof('2.2.2.2'))).statusCode).toBe(429)
    })
  })
})
