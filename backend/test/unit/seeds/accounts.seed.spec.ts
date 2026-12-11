import { randomUUID, UUID } from 'crypto'
import { isAnonymizedPhone } from '@/modules/customer/domain/anonymization'
import { Cpf } from '@/modules/customer/domain/value-objects/cpf.vo'
import { ORDER_CODE_ALPHABET } from '@/modules/order/domain/services/order-code'
import {
  buildAccountScenario,
  cpfFromBase,
  distanceKm,
  SEED_CONSENT_VERSION
} from '@/shared/infra/database/seeds/accounts.seed'

// 4 cidades com 3 revendedoras cada, no mesmo ponto (como no seed real: várias dividem as
// coordenadas da cidade); 10 cidades distantes entre si, para haver gente "mais próxima" única.
const resellers = Array.from({ length: 30 }, (_, i) => ({
  id: randomUUID() as UUID,
  lat: -23.5 - Math.floor(i / 3) * 2.1,
  lng: -46.6 + Math.floor(i / 3) * 1.7
}))
const RADIUS = 30
const BAND = 1
const modelIds = Array.from({ length: 4 }, () => randomUUID() as UUID)
const now = new Date('2026-12-05T12:00:00Z')
const day = 24 * 60 * 60 * 1000

describe('seed de contas de clientes e orders', () => {
  const s = buildAccountScenario({
    resellers,
    modelIds,
    now,
    radiusKm: RADIUS,
    tieBandKm: BAND
  })
  const byId = new Map(s.accounts.map((a) => [a.id, a]))

  it('gera CPFs válidos, únicos, e e-mails e subs únicos', () => {
    const cpfs = s.accounts.map((a) => a.cpf).filter(Boolean) as string[]
    expect(cpfs.length).toBeGreaterThan(5)
    for (const cpf of cpfs) expect(Cpf.isValid(cpf)).toBe(true)
    expect(new Set(cpfs).size).toBe(cpfs.length)
    const emails = s.accounts.map((a) => a.email).filter(Boolean)
    expect(new Set(emails).size).toBe(emails.length)
    const subs = s.accounts.map((a) => a.cognitoSub).filter(Boolean)
    expect(new Set(subs).size).toBe(subs.length)
  })

  it('cpfFromBase calcula os dígitos verificadores', () => {
    expect(Cpf.isValid(cpfFromBase('111444777'))).toBe(true)
    expect(cpfFromBase('111444777')).toBe('11144477735')
  })

  it('cobre contas ativas, pendentes e removidas', () => {
    const count = (st: string) =>
      s.accounts.filter((a) => a.status === st).length
    expect(count('ACTIVE')).toBeGreaterThanOrEqual(8)
    expect(count('PENDING_PROFILE')).toBeGreaterThanOrEqual(1)
    expect(count('DELETED')).toBeGreaterThanOrEqual(1)
  })

  it('conta ativa tem CPF, CEP, localização e aceite com a versão do consentimento', () => {
    for (const a of s.accounts.filter((x) => x.status === 'ACTIVE')) {
      expect(a.cpf && a.cep && a.lat && a.lng).toBeTruthy()
      expect(a.termsAcceptedAt).toBeInstanceOf(Date)
      expect(a.termsVersion).toBe(SEED_CONSENT_VERSION)
      // marketing só tem data quando há consentimento
      expect(a.marketingConsentAt !== null).toBe(a.marketingConsent)
    }
  })

  it('conta pendente não tem CPF nem aceite', () => {
    for (const a of s.accounts.filter((x) => x.status === 'PENDING_PROFILE')) {
      expect(a.cpf).toBeNull()
      expect(a.termsAcceptedAt).toBeNull()
      expect(a.termsVersion).toBeNull()
    }
  })

  it('conta removida está anonimizada, com telefone-marcador único, e fica na carteira', () => {
    const removidas = s.accounts.filter((a) => a.status === 'DELETED')
    for (const a of removidas) {
      expect(a.name).toBe('Cliente removida')
      expect(isAnonymizedPhone(a.phone)).toBe(true)
      expect(a.email).toBeNull()
      expect(a.cpf).toBeNull()
      expect(a.cep).toBeNull()
      expect(a.lat).toBeNull()
      expect(a.portfolioOf.length).toBeGreaterThan(0)
    }
    expect(new Set(removidas.map((a) => a.phone)).size).toBe(removidas.length)
  })

  it('há cliente na carteira de mais de uma revendedora (N:N)', () => {
    expect(s.accounts.some((a) => a.portfolioOf.length > 1)).toBe(true)
  })

  it('orders cobrem todos os status e os três modos de atribuição', () => {
    const statuses = new Set(s.orders.map((l) => l.status))
    for (const st of ['NEW', 'CONTACTED', 'CONFIRMED', 'LOST', 'EXPIRED']) {
      expect(statuses.has(st as never)).toBe(true)
    }
    const modes = new Set(s.orders.map((l) => l.assignedBy))
    for (const m of ['NEAREST', 'ROUND_ROBIN', 'FALLBACK_ADMIN']) {
      expect(modes.has(m as never)).toBe(true)
    }
  })

  it('códigos de pedido têm 6 caracteres do alfabeto e são únicos', () => {
    const codes = s.orders.map((l) => l.code)
    expect(new Set(codes).size).toBe(codes.length)
    for (const c of codes) {
      expect(c).toHaveLength(6)
      for (const ch of c) expect(ORDER_CODE_ALPHABET).toContain(ch)
    }
  })

  it('só expira order que ficou Novo por mais de 14 dias; Novo não passa de 14', () => {
    for (const l of s.orders) {
      const idade = (now.getTime() - l.createdAt.getTime()) / day
      if (l.status === 'EXPIRED') expect(idade).toBeGreaterThan(14)
      if (l.status === 'NEW') expect(idade).toBeLessThanOrEqual(14)
      if (l.status === 'EXPIRED' || l.status === 'NEW') {
        expect(l.contactedAt).toBeNull()
      } else {
        expect(l.contactedAt).toBeInstanceOf(Date)
      }
    }
  })

  const elegiveis = () =>
    resellers.filter((r) => s.optInResellers.includes(r.id))
  const ponto = (customerId: UUID) => {
    const c = byId.get(customerId)!
    return { lat: c.lat as number, lng: c.lng as number }
  }

  it('segue o roteamento: fallback só sem ninguém no raio, e fora do raio nunca há revendedora', () => {
    for (const l of s.orders) {
      const noRaio = elegiveis().filter(
        (r) => distanceKm(ponto(l.customerId), r) <= RADIUS
      )
      if (l.assignedBy === 'FALLBACK_ADMIN') {
        expect(noRaio).toHaveLength(0)
        expect(l.resellerId).toBeNull()
        expect(l.distanceKm).toBeNull()
      } else {
        expect(noRaio.map((r) => r.id)).toContain(l.resellerId)
        expect(l.distanceKm).not.toBeNull()
        expect(l.distanceKm as number).toBeLessThanOrEqual(RADIUS)
      }
    }
  })

  it('NEAREST: vencedora única na faixa; ROUND_ROBIN: empate de 2 ou mais na faixa do melhor', () => {
    for (const l of s.orders.filter((x) => x.assignedBy !== 'FALLBACK_ADMIN')) {
      const dists = elegiveis()
        .map((r) => distanceKm(ponto(l.customerId), r))
        .filter((d) => d <= RADIUS)
      const best = Math.min(...dists)
      const naFaixa = dists.filter((d) => d - best <= BAND + 1e-9).length
      expect(l.distanceKm).toBeCloseTo(best, 1)
      expect(l.assignedBy).toBe(naFaixa > 1 ? 'ROUND_ROBIN' : 'NEAREST')
    }
  })

  it('no rodízio, as empatadas se alternam (a que recebeu há mais tempo vai depois)', () => {
    const rr = s.orders
      .filter((l) => l.assignedBy === 'ROUND_ROBIN')
      .sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime())
    expect(rr.length).toBeGreaterThanOrEqual(2)
    expect(new Set(rr.map((l) => l.resellerId)).size).toBeGreaterThan(1)
  })

  it('todo pedido aponta para conta ativa e para um modelo da lista', () => {
    for (const l of s.orders) {
      expect(byId.get(l.customerId)?.status).toBe('ACTIVE')
      expect(modelIds).toContain(l.productModelId)
    }
  })

  it('há pedido de 3 itens, pedido de 1 item e um migrado (1 item); itens são modelos distintos', () => {
    const sizes = s.orders.map((o) => o.items.length)
    expect(sizes).toContain(3)
    expect(sizes).toContain(1)
    for (const o of s.orders) {
      expect(o.items.length).toBeGreaterThanOrEqual(1)
      expect(o.items[0].productModelId).toBe(o.productModelId)
      expect(new Set(o.items.map((i) => i.productModelId)).size).toBe(
        o.items.length
      )
      for (const i of o.items) {
        expect(modelIds).toContain(i.productModelId)
        expect(i.quantity).toBeGreaterThanOrEqual(1)
      }
    }
    const migrados = s.orders.filter((o) => o.migrated)
    expect(migrados).toHaveLength(1)
    expect(migrados[0].items).toHaveLength(1)
    expect(migrados[0].items[0].quantity).toBe(1)
    expect(
      s.orders.filter((o) => o.status === 'NEW' && o.items.length === 3)
    ).toHaveLength(1)
  })

  it('recusa cenário sem revendedoras ou sem modelos', () => {
    expect(() =>
      buildAccountScenario({ resellers: resellers.slice(0, 2), modelIds, now })
    ).toThrow()
    expect(() =>
      buildAccountScenario({ resellers, modelIds: [], now })
    ).toThrow()
  })
})
