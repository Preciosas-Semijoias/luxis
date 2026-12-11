/**
 * Amostra de CONTAS DE CLIENTES e ORDERS para desenvolvimento.
 *
 * Roda ao fim do `seed:dev` (depois do catálogo) e cobre o que as entidades
 * ganharam no plano institucional + catálogo + AWS, que o resto do seed (clientes
 * só com nome e telefone, `LEGACY`) não exercita:
 *   - contas ACTIVE: CPF com hash + cifra `v2:` (id da cliente no contexto) + máscara,
 *     CEP e coordenadas, `cognito_sub`, aceite de termos com `terms_version`
 *     e consentimento de marketing (com e sem);
 *   - contas PENDING_PROFILE (entraram pelo Cognito e ainda não completaram o perfil);
 *   - contas DELETED anonimizadas (nome "Cliente removida", telefone-marcador
 *     `00` + 11 dígitos, sem e-mail, CPF, CEP nem localização), mantidas por estarem em carteira;
 *   - carteira N:N compartilhada: a mesma cliente em mais de uma revendedora;
 *   - revendedoras com `orders_opt_in` (e localização, que o seed já dá);
 *   - pedidos em todos os status (NEW, CONTACTED, CONFIRMED, LOST, EXPIRED) e nos três
 *     modos de atribuição (NEAREST, ROUND_ROBIN, FALLBACK_ADMIN), com distância.
 *
 * As contas NÃO existem no `cognito-local` (o `cognito_sub` é fictício): servem para
 * ver telas, listas, filtros e o roteamento; para entrar no site, cadastre uma conta nova
 * (os códigos de confirmação saem em `docker compose logs cognito-local`).
 * Tudo aqui é dado de teste (CPFs gerados, e-mails `@exemplo.dev`).
 */
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { anonymizedPhoneFor } from '@/modules/customer/domain/anonymization'
import { Cpf } from '@/modules/customer/domain/value-objects/cpf.vo'
import { ORDER_CODE_ALPHABET } from '@/modules/order/domain/services/order-code'
import { orderItemsKey } from '@/modules/order/domain/services/order-idempotency'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'
import { CpfVault } from '@/shared/infra/crypto/cpf-vault.port'

/** Mesma versão do texto de consentimento do site (`site/src/content/legal/consent.ts`). */
export const SEED_CONSENT_VERSION = '2026-12-rascunho'

const DAY_MS = 24 * 60 * 60 * 1000

export interface SeedReseller {
  id: UUID
  lat: number
  lng: number
}

export interface SeedAccount {
  id: UUID
  name: string
  phone: string
  email: string | null
  cpf: string | null
  cep: string | null
  lat: number | null
  lng: number | null
  cognitoSub: string | null
  marketingConsent: boolean
  marketingConsentAt: Date | null
  termsAcceptedAt: Date | null
  termsVersion: string | null
  status: 'ACTIVE' | 'PENDING_PROFILE' | 'DELETED'
  /** Índices (em `resellers`) das revendedoras que têm a cliente na carteira. */
  portfolioOf: number[]
}

export type SeedOrderStatus =
  | 'NEW'
  | 'CONTACTED'
  | 'CONFIRMED'
  | 'LOST'
  | 'EXPIRED'
export type SeedAssignedBy = 'NEAREST' | 'ROUND_ROBIN' | 'FALLBACK_ADMIN'

export interface SeedOrder {
  id: UUID
  code: string
  customerId: UUID
  /** Primeiro modelo do pedido (atalho para os testes). */
  productModelId: UUID
  /** Itens do pedido (1 a 3 modelos distintos, com quantidade). */
  items: { productModelId: UUID; quantity: number }[]
  /** Pedido vindo da migração de leads antigos (1 item, sem aviso de preço). */
  migrated: boolean
  resellerId: UUID | null
  assignedBy: SeedAssignedBy
  distanceKm: number | null
  status: SeedOrderStatus
  waOpenedAt: Date | null
  contactedAt: Date | null
  createdAt: Date
}

export interface AccountScenario {
  accounts: SeedAccount[]
  orders: SeedOrder[]
  /** Revendedoras que entram no roteamento (`orders_opt_in = true`). */
  optInResellers: UUID[]
}

/** Gerador pseudoaleatório determinístico (o mesmo cenário a cada `seed:dev`). */
function rng(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** CPF válido (dígitos verificadores corretos) a partir de 9 dígitos-base. */
export function cpfFromBase(base: string): string {
  const digits = base.replace(/\D/g, '').padStart(9, '0').slice(0, 9)
  const dv = (d: string) => {
    let sum = 0
    for (let i = 0; i < d.length; i++) sum += Number(d[i]) * (d.length + 1 - i)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  const d1 = dv(digits)
  const d2 = dv(`${digits}${d1}`)
  return `${digits}${d1}${d2}`
}

/** Distância em km entre dois pontos (haversine). */
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const rad = (v: number) => (v * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

const ACTIVE_NAMES = [
  'Camila Duarte',
  'Fernanda Teixeira',
  'Patrícia Moraes',
  'Larissa Campos',
  'Bianca Rezende',
  'Letícia Fontes',
  'Gabriela Siqueira',
  'Aline Barros',
  'Vanessa Prado',
  'Débora Lacerda'
]
const PENDING_NAMES = ['Tatiane Ribeiro', 'Mônica Azevedo']
const CEPS = [
  '01310100',
  '30130010',
  '80010000',
  '90010000',
  '40020000',
  '50010000',
  '60060000',
  '70040010',
  '69010000',
  '66010000'
]

const phoneFor = (i: number) => `119${String(80000000 + i * 7919).slice(0, 8)}`
const emailFor = (name: string, i: number) =>
  `${name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '.')}${i}@exemplo.dev`

/**
 * Monta as contas e os pedidos do cenário. Puro (sem banco): recebe as
 * revendedoras com localização e os modelos publicados.
 */
export function buildAccountScenario(input: {
  resellers: SeedReseller[]
  modelIds: UUID[]
  now: Date
  /** Mesmas regras de `site_settings` (padrões: 30 km de raio, faixa de empate de 1 km). */
  radiusKm?: number
  tieBandKm?: number
}): AccountScenario {
  const { resellers, modelIds, now } = input
  const radiusKm = input.radiusKm ?? 30
  const tieBandKm = input.tieBandKm ?? 1
  if (resellers.length < 3) {
    throw new Error('O cenário de contas precisa de ao menos 3 revendedoras')
  }
  if (modelIds.length === 0) {
    throw new Error(
      'O cenário de pedidos precisa de ao menos 1 modelo publicado'
    )
  }
  const random = rng(20261205)
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS)
  // Elegíveis ao roteamento: duas revendedoras no MESMO ponto (empate => rodízio) e uma por
  // cidade nas demais (vencedora única => "mais próxima"). Muitas compartilham as coordenadas da cidade.
  const byPlace = new Map<string, SeedReseller[]>()
  for (const r of resellers) {
    const key = `${r.lat.toFixed(2)},${r.lng.toFixed(2)}`
    byPlace.set(key, [...(byPlace.get(key) ?? []), r])
  }
  const places = [...byPlace.values()].sort((a, b) => b.length - a.length)
  const optIn: SeedReseller[] = []
  places.slice(0, 9).forEach((group, i) => {
    optIn.push(...group.slice(0, i === 0 ? 2 : 1))
  })
  // pontos de moradia das clientes: um por cidade elegível (o primeiro é o do empate)
  const homes = places.slice(0, 9).map((g) => g[0])
  // moradia fora de qualquer raio (cai na administração)
  const FAR = { lat: -3.12, lng: -60.02 }

  const accounts: SeedAccount[] = []
  ACTIVE_NAMES.forEach((name, i) => {
    const far = i >= ACTIVE_NAMES.length - 2
    const home = far ? FAR : homes[i % homes.length]
    const accepted = ago(5 + i * 9)
    const marketing = i % 3 !== 0
    accounts.push({
      id: randomUUID(),
      name,
      phone: phoneFor(i),
      email: emailFor(name, i),
      cpf: cpfFromBase(String(123456000 + i * 1117)),
      cep: far ? '69010000' : CEPS[i % CEPS.length],
      // perto do ponto da revendedora (≈ até 4 km): dentro do raio e, no ponto do empate, em rodízio
      lat: Number((home.lat + (random() - 0.5) * 0.06).toFixed(5)),
      lng: Number((home.lng + (random() - 0.5) * 0.06).toFixed(5)),
      cognitoSub: `dev-sub-ativa-${i}`,
      marketingConsent: marketing,
      marketingConsentAt: marketing ? accepted : null,
      termsAcceptedAt: accepted,
      termsVersion: SEED_CONSENT_VERSION,
      status: 'ACTIVE',
      // a cada 4 clientes, uma está na carteira de duas revendedoras (N:N compartilhada)
      portfolioOf:
        i % 4 === 0
          ? [(i * 3) % resellers.length, (i * 3 + 1) % resellers.length]
          : [(i * 3) % resellers.length]
    })
  })
  PENDING_NAMES.forEach((name, i) => {
    accounts.push({
      id: randomUUID(),
      name,
      phone: phoneFor(50 + i),
      email: emailFor(name, 50 + i),
      cpf: null,
      cep: null,
      lat: null,
      lng: null,
      cognitoSub: `dev-sub-pendente-${i}`,
      marketingConsent: false,
      marketingConsentAt: null,
      termsAcceptedAt: null,
      termsVersion: null,
      status: 'PENDING_PROFILE',
      portfolioOf: []
    })
  })
  for (let i = 0; i < 2; i++) {
    const id = randomUUID()
    accounts.push({
      id,
      name: 'Cliente removida',
      phone: anonymizedPhoneFor(id),
      email: null,
      cpf: null,
      cep: null,
      lat: null,
      lng: null,
      cognitoSub: null,
      marketingConsent: false,
      marketingConsentAt: null,
      termsAcceptedAt: null,
      termsVersion: null,
      status: 'DELETED',
      // só existe a linha por causa da carteira (senão seria apagada de vez)
      portfolioOf: [i]
    })
  }

  // ---- Pedidos ---------------------------------------------------------------
  const usedCodes = new Set<string>()
  const newCode = () => {
    for (;;) {
      let code = ''
      for (let i = 0; i < 6; i++) {
        code +=
          ORDER_CODE_ALPHABET[Math.floor(random() * ORDER_CODE_ALPHABET.length)]
      }
      if (!usedCodes.has(code)) {
        usedCodes.add(code)
        return code
      }
    }
  }
  const active = accounts.filter((a) => a.status === 'ACTIVE')
  const farCount = 2
  // `cust`: índice em `active`; as duas últimas moram fora do raio (administração atende).
  // O "como foi atribuído" NÃO é escolhido aqui: sai do roteamento abaixo.
  const plan: {
    cust: number
    status: SeedOrderStatus
    ageDays: number
    waOpened: boolean
    /** Quantidade de modelos distintos no pedido (padrão 1). */
    itemCount?: number
    migrated?: boolean
  }[] = [
    // NEW: recentes (a rotina diária só expira NEW com mais de 14 dias)
    { cust: 0, status: 'NEW', ageDays: 0.2, waOpened: false, itemCount: 3 },
    { cust: 1, status: 'NEW', ageDays: 1, waOpened: true, itemCount: 1 },
    { cust: 2, status: 'NEW', ageDays: 3, waOpened: true },
    { cust: 0, status: 'NEW', ageDays: 6, waOpened: true },
    { cust: 8, status: 'NEW', ageDays: 11, waOpened: false },
    { cust: 3, status: 'CONTACTED', ageDays: 4, waOpened: true },
    { cust: 4, status: 'CONTACTED', ageDays: 8, waOpened: true },
    { cust: 0, status: 'CONTACTED', ageDays: 12, waOpened: true },
    {
      cust: 9,
      status: 'CONTACTED',
      ageDays: 20,
      waOpened: true,
      migrated: true
    },
    { cust: 5, status: 'CONFIRMED', ageDays: 9, waOpened: true },
    { cust: 9, status: 'CONFIRMED', ageDays: 25, waOpened: true },
    { cust: 6, status: 'LOST', ageDays: 13, waOpened: true },
    { cust: 7, status: 'LOST', ageDays: 30, waOpened: true },
    // EXPIRED: NEW que passou de 14 dias sem andamento
    { cust: 1, status: 'EXPIRED', ageDays: 16, waOpened: false },
    { cust: 0, status: 'EXPIRED', ageDays: 22, waOpened: true },
    { cust: 8, status: 'EXPIRED', ageDays: 40, waOpened: false }
  ]
  if (active.length < farCount + 1)
    throw new Error('contas ativas insuficientes')

  // Roteamento do backend (`pickReseller`): candidatas dentro do raio; a mais próxima ganha;
  // quem estiver a até `tieBandKm` dela empata e o rodízio escolhe a que recebeu pedido há mais
  // tempo (nunca recebeu primeiro), depois o menor id. Sem candidata: administração.
  const lastOrderAt = new Map<UUID, number>()
  const route = (point: { lat: number; lng: number }) => {
    const candidates = optIn
      .map((r) => ({ r, d: distanceKm(point, r) }))
      .filter((c) => c.d <= radiusKm)
    if (candidates.length === 0) return null
    const best = Math.min(...candidates.map((c) => c.d))
    const tied = candidates
      .filter((c) => c.d - best <= tieBandKm + 1e-9)
      .sort((x, y) => {
        const lx = lastOrderAt.get(x.r.id) ?? Number.NEGATIVE_INFINITY
        const ly = lastOrderAt.get(y.r.id) ?? Number.NEGATIVE_INFINITY
        if (lx !== ly) return lx < ly ? -1 : 1
        return x.r.id < y.r.id ? -1 : x.r.id > y.r.id ? 1 : 0
      })
    return {
      reseller: tied[0].r,
      distance: Number(tied[0].d.toFixed(2)),
      by: (tied.length > 1 ? 'ROUND_ROBIN' : 'NEAREST') as SeedAssignedBy
    }
  }

  // do mais antigo para o mais novo, como aconteceria de verdade (o rodízio depende da ordem)
  const orders: SeedOrder[] = plan
    .filter((p) => p.cust < active.length)
    .sort((x, y) => y.ageDays - x.ageDays)
    .map((p) => {
      const customer = active[p.cust]
      const point = {
        lat: customer.lat as number,
        lng: customer.lng as number
      }
      const created = ago(p.ageDays)
      const routed = route(point)
      if (routed) lastOrderAt.set(routed.reseller.id, created.getTime())
      const count = Math.min(p.itemCount ?? 1, modelIds.length)
      const first = pick(modelIds)
      const others = modelIds.filter((m) => m !== first)
      const chosen = [first, ...others.slice(0, count - 1)]
      // 3 itens: quantidades 1, 2 e 1; migrado e os demais: quantidade 1
      const items = chosen.map((productModelId, i) => ({
        productModelId,
        quantity: count === 3 && i === 1 ? 2 : 1
      }))
      const progressed = p.status !== 'NEW' && p.status !== 'EXPIRED'
      return {
        id: randomUUID(),
        code: newCode(),
        customerId: customer.id,
        productModelId: first,
        items,
        migrated: p.migrated === true,
        resellerId: routed?.reseller.id ?? null,
        assignedBy: routed?.by ?? 'FALLBACK_ADMIN',
        distanceKm: routed?.distance ?? null,
        status: p.status,
        waOpenedAt: p.waOpened
          ? new Date(created.getTime() + 5 * 60 * 1000)
          : null,
        contactedAt: progressed
          ? new Date(created.getTime() + 3 * 60 * 60 * 1000)
          : null,
        createdAt: created
      }
    })

  return {
    accounts,
    orders,
    optInResellers: optIn.map((r) => r.id)
  }
}

/** Grava o cenário. Roda depois de os usuários, o catálogo e as carteiras existirem. */
export async function seedAccounts(deps: {
  ds: DataSource
  hasher: CpfHasher
  vault: CpfVault
  now?: Date
}): Promise<{ accounts: number; orders: number; optIn: number }> {
  const { ds, hasher, vault } = deps
  const now = deps.now ?? new Date()

  const resellers = (
    (await ds.query(
      `SELECT id, lat, lng FROM users
        WHERE role = 'RESELLER' AND lat IS NOT NULL AND lng IS NOT NULL
        ORDER BY (email IN ('marina@preciosas.dev','renata@preciosas.dev','julia@preciosas.dev')) DESC, email`
    )) as { id: UUID; lat: string; lng: string }[]
  ).map((r) => ({ id: r.id, lat: Number(r.lat), lng: Number(r.lng) }))

  const modelIds = (
    (await ds.query(
      `SELECT id FROM product_models
        WHERE published_at IS NOT NULL AND published_at <= now()
        ORDER BY name`
    )) as { id: UUID }[]
  ).map((m) => m.id)

  const [settings] = (await ds.query(
    `SELECT radius_km, tie_band_km FROM site_settings WHERE id = 1`
  )) as { radius_km: number | string; tie_band_km: number | string }[]
  const scenario = buildAccountScenario({
    resellers,
    modelIds,
    now,
    radiusKm: settings ? Number(settings.radius_km) : undefined,
    tieBandKm: settings ? Number(settings.tie_band_km) : undefined
  })

  for (const a of scenario.accounts) {
    let hash: string | null = null
    let cipher: string | null = null
    let mask: string | null = null
    if (a.cpf) {
      const cpf = new Cpf(a.cpf)
      hash = hasher.hash(cpf.getValue())
      cipher = await vault.encrypt(cpf.getValue(), a.id)
      mask = cpf.mask()
    }
    await ds.query(
      `INSERT INTO customers
         (id, name, phone, email, cpf_hash, cpf_cipher, cpf_mask, cep, lat, lng,
          cognito_sub, marketing_consent, marketing_consent_at, terms_accepted_at,
          terms_version, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [
        a.id,
        a.name,
        a.phone,
        a.email,
        hash,
        cipher,
        mask,
        a.cep,
        a.lat,
        a.lng,
        a.cognitoSub,
        a.marketingConsent,
        a.marketingConsentAt,
        a.termsAcceptedAt,
        a.termsVersion,
        a.status
      ]
    )
    for (const index of a.portfolioOf) {
      const resellerId = resellers[index].id
      await ds.query(
        `INSERT INTO customer_portfolio_customers (portfolio_id, customer_id)
           SELECT id, $2 FROM customer_portfolios WHERE "resellerId" = $1
         ON CONFLICT DO NOTHING`,
        [resellerId, a.id]
      )
      await ds.query(
        `UPDATE customer_portfolios
            SET "customerIds" = array_append("customerIds", $2::uuid)
          WHERE "resellerId" = $1 AND NOT ($2::uuid = ANY("customerIds"))`,
        [resellerId, a.id]
      )
    }
  }

  for (const l of scenario.orders) {
    await ds.query(
      `INSERT INTO orders
         (id, code, customer_id, items_key, reseller_id, assigned_by,
          distance_km, status, wa_opened_at, contacted_at, created_at, updated_at,
          migrated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12)`,
      [
        l.id,
        l.code,
        l.customerId,
        orderItemsKey(l.items),
        l.resellerId,
        l.assignedBy,
        l.distanceKm,
        l.status,
        l.waOpenedAt,
        l.contactedAt,
        l.createdAt,
        l.migrated
      ]
    )
    // preço gravado = preço sugerido do modelo no momento do seed (como o fechamento do carrinho)
    for (const item of l.items) {
      await ds.query(
        `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price)
         SELECT uuid_generate_v4(), $1, pm.id, $3, pm.suggested_price
           FROM product_models pm WHERE pm.id = $2`,
        [l.id, item.productModelId, item.quantity]
      )
    }
  }

  // Elegíveis ao roteamento + "último pedido recebido" (desempate do rodízio).
  await ds.query(
    `UPDATE users SET orders_opt_in = true WHERE id = ANY($1::uuid[])`,
    [scenario.optInResellers]
  )
  await ds.query(
    `UPDATE users u SET last_order_at = s.last
       FROM (SELECT reseller_id, max(created_at) AS last FROM orders
              WHERE reseller_id IS NOT NULL GROUP BY reseller_id) s
      WHERE u.id = s.reseller_id`
  )

  return {
    accounts: scenario.accounts.length,
    orders: scenario.orders.length,
    optIn: scenario.optInResellers.length
  }
}
