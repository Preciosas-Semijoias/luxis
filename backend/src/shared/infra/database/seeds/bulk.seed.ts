/**
 * Fase de VOLUME do seed de desenvolvimento.
 *
 * Roda depois do cenário curado (`main.seed.ts`) e acrescenta dados na escala
 * que exercita as otimizações (páginas no servidor, resumos agregados, KPIs,
 * busca): dezenas de revendedoras, milhares de peças, vendas, romaneios etc.
 * Tudo passa pelos casos de uso reais, então as regras de negócio valem. Só
 * as datas são ajustadas por SQL (histórico de ~11 meses).
 *
 * Tamanho: `SEED_SCALE` (padrão `large`; `small` pula esta fase) e
 * `SEED_FACTOR` (multiplicador, padrão 1) para ir além.
 * Os números são determinísticos: mesma execução, mesmos dados.
 */
import { DataSource } from 'typeorm'
import { UUID } from 'crypto'
import { CreateUserUseCase } from '@/modules/user/application/use-cases/create-user.use-case'
import { UpdateUserRoleUseCase } from '@/modules/user/application/use-cases/update-user-role.use-case'
import { DisableUserUseCase } from '@/modules/user/application/use-cases/disable-user.use-case'
import { CreateSupplierUseCase } from '@/modules/supplier/application/use-cases/create-supplier.use-case'
import { CreateBatchUseCase } from '@/modules/batch/application/use-cases/create-batch.use-case'
import { CreateShipmentUseCase } from '@/modules/shipment/application/use-cases/create-shipment.use-case'
import { UpdateStatusShipmentUseCase } from '@/modules/shipment/application/use-cases/update-status-shipment.use-case'
import { CreateCustomerUseCase } from '@/modules/customer/application/use-cases/create-customer.use-case'
import { CreateSaleUseCase } from '@/modules/sale/application/use-cases/create/create-sale.use-case'
import { ConfirmSaleUseCase } from '@/modules/sale/application/use-cases/confirm-sale.use-case'
import { MarkInstallmentPaidUseCase } from '@/modules/sale/application/use-cases/mark-installment-paid.use-case'
import { UpdateSaleStatusUseCase } from '@/modules/sale/application/use-cases/update-sale-status.use-case'
import { CreateReturnUseCase } from '@/modules/return/application/use-cases/create-return.use-case'
import { UpdateReturnStatusUseCase } from '@/modules/return/application/use-cases/update-return-status.use-case'
import { CreateOwnershipTransferUseCase } from '@/modules/ownership-transfer/application/use-cases/create-ownership-transfer.use-case'
import { UpdateStatusOwnershipTransferUseCase } from '@/modules/ownership-transfer/application/use-cases/update-status-ownership-transfer.use-case'
import { RequestPasswordResetUseCase } from '@/modules/auth/application/use-cases/request-password-reset.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { FederativeUnit } from '@/modules/user/domain/enums/federative-unit.enum'
import { Country } from '@/modules/user/domain/enums/country.enum'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { ShipmentStatus } from '@/modules/shipment/domain/enums/shipment-status.enum'
import { ReturnStatus } from '@/modules/return/domain/enums/return-status.enum'
import { OwnershipTransferStatus } from '@/modules/ownership-transfer/domain/enums/ownership-transfer-status.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

type Getter = <T>(token: new (...args: never[]) => T) => T

export interface BulkContext {
  get: Getter
  ds: DataSource
  password: string
  admin: UserPayload
  bootstrapAdmin: UserPayload
  /** Revendedoras do cenário curado (continuam com login e ganham volume). */
  baseResellers: { id: UUID; payload: UserPayload }[]
  /** Peças já reservadas pelo cenário curado (vendas/devoluções pendentes). */
  used: Set<string>
  supplierIds: UUID[]
  categoryIds: UUID[]
  photo: (slug: string) => string
  slug: (text: string) => string
  daysAgo: (n: number) => Date
}

export function bulkFactor(): number {
  const scale = (process.env.SEED_SCALE ?? 'large').toLowerCase()
  if (scale === 'small') return 0
  const factor = Number(process.env.SEED_FACTOR ?? 1)
  return Number.isFinite(factor) && factor > 0 ? factor : 1
}

// ---- gerador pseudoaleatório determinístico ---------------------------------
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FIRST = [
  'Alice',
  'Amanda',
  'Aline',
  'Bárbara',
  'Beatriz',
  'Bruna',
  'Camila',
  'Carla',
  'Carolina',
  'Cecília',
  'Clara',
  'Daniela',
  'Denise',
  'Eduarda',
  'Elisa',
  'Fabiana',
  'Flávia',
  'Giovana',
  'Helena',
  'Ingrid',
  'Isadora',
  'Janaína',
  'Juliana',
  'Kátia',
  'Laís',
  'Letícia',
  'Lívia',
  'Luana',
  'Luiza',
  'Manuela',
  'Márcia',
  'Mariana',
  'Michele',
  'Nádia',
  'Natasha',
  'Olívia',
  'Paula',
  'Priscila',
  'Rafaela',
  'Raquel',
  'Renata',
  'Sabrina',
  'Sandra',
  'Simone',
  'Talita',
  'Valéria',
  'Vanessa',
  'Vera',
  'Vitória',
  'Yasmin'
]
const LAST = [
  'Almeida',
  'Araújo',
  'Barbosa',
  'Batista',
  'Borges',
  'Campos',
  'Castro',
  'Coelho',
  'Correia',
  'Costa',
  'Dias',
  'Duarte',
  'Farias',
  'Ferraz',
  'Gomes',
  'Guimarães',
  'Lacerda',
  'Machado',
  'Martins',
  'Melo',
  'Miranda',
  'Moraes',
  'Moura',
  'Nascimento',
  'Oliveira',
  'Paiva',
  'Peixoto',
  'Ramos',
  'Rezende',
  'Santana',
  'Santos',
  'Soares',
  'Tavares',
  'Teixeira',
  'Vasconcelos',
  'Viana'
]
const CITIES: [string, FederativeUnit, string][] = [
  ['São Paulo', FederativeUnit.SP, '01310100'],
  ['Campinas', FederativeUnit.SP, '13010000'],
  ['Rio de Janeiro', FederativeUnit.RJ, '20040020'],
  ['Niterói', FederativeUnit.RJ, '24020000'],
  ['Belo Horizonte', FederativeUnit.MG, '30130010'],
  ['Uberlândia', FederativeUnit.MG, '38400000'],
  ['Curitiba', FederativeUnit.PR, '80010000'],
  ['Londrina', FederativeUnit.PR, '86010000'],
  ['Porto Alegre', FederativeUnit.RS, '90010000'],
  ['Florianópolis', FederativeUnit.SC, '88010000'],
  ['Salvador', FederativeUnit.BA, '40010000'],
  ['Recife', FederativeUnit.PE, '50010000'],
  ['Fortaleza', FederativeUnit.CE, '60010000'],
  ['Goiânia', FederativeUnit.GO, '74010000']
]
const SUPPLIER_NAMES = [
  'Prata & Ouro Atacado',
  'Reluz Folheados',
  'Maison Bijoux',
  'Estrela do Sul Semijoias',
  'Fio de Ouro',
  'Cintila Acessórios',
  'Aurora Metais Finos',
  'Lumi Joias',
  'Bella Peça Folheados'
]
const KINDS: [string, number][] = [
  ['Brinco', 0],
  ['Colar', 1],
  ['Anel', 2],
  ['Pulseira', 3]
]
const STYLES = [
  'Argola',
  'Gota',
  'Ponto de Luz',
  'Coração',
  'Estrela',
  'Lua',
  'Trevo',
  'Infinito',
  'Navete',
  'Solitário',
  'Riviera',
  'Medalha',
  'Berloque',
  'Pérola',
  'Cristal',
  'Zircônia',
  'Cravejado',
  'Trançado',
  'Elos',
  'Flor'
]
const FINISH = ['Dourado', 'Ródio', 'Rosé', 'Prateado', 'Grafite']

/** Sigla do modelo no número de série (mesma regra de `SerialNumber`, nomes de 3 palavras). */
const serialAbbr = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

const pad = (n: number, size = 2) => String(n).padStart(size, '0')

export async function seedBulk(ctx: BulkContext, factor: number) {
  const { ds } = ctx
  const rand = mulberry32(20260412)
  const int = (min: number, max: number) =>
    min + Math.floor(rand() * (max - min + 1))
  const choice = <T>(list: readonly T[]): T => list[int(0, list.length - 1)]
  const chance = (p: number) => rand() < p
  const scaled = (n: number) => Math.max(1, Math.round(n * factor))
  const started = Date.now()
  const lap = (label: string) =>
    console.log(
      `  [bulk ${((Date.now() - started) / 1000).toFixed(0)}s] ${label}`
    )

  const createUser = ctx.get(CreateUserUseCase)
  const updateRole = ctx.get(UpdateUserRoleUseCase)
  const disableUser = ctx.get(DisableUserUseCase)
  const createSupplier = ctx.get(CreateSupplierUseCase)
  const createBatch = ctx.get(CreateBatchUseCase)
  const createShipment = ctx.get(CreateShipmentUseCase)
  const updateShipment = ctx.get(UpdateStatusShipmentUseCase)
  const createCustomer = ctx.get(CreateCustomerUseCase)
  const createSale = ctx.get(CreateSaleUseCase)
  const confirmSale = ctx.get(ConfirmSaleUseCase)
  const payInstallments = ctx.get(MarkInstallmentPaidUseCase)
  const updateSaleStatus = ctx.get(UpdateSaleStatusUseCase)
  const createReturn = ctx.get(CreateReturnUseCase)
  const updateReturn = ctx.get(UpdateReturnStatusUseCase)
  const createTransfer = ctx.get(CreateOwnershipTransferUseCase)
  const updateTransfer = ctx.get(UpdateStatusOwnershipTransferUseCase)
  const requestReset = ctx.get(RequestPasswordResetUseCase)

  console.log(`\nFase de volume (fator ${factor})...`)

  // ---- 1. Revendedoras, pendentes e desativadas ------------------------------
  type Reseller = { id: UUID; payload: UserPayload; day0: number }
  const resellers: Reseller[] = ctx.baseResellers.map((r) => ({
    ...r,
    day0: 330
  }))
  const makePerson = async (index: number) => {
    const name = choice(FIRST)
    const surname = `${choice(LAST)} ${choice(LAST)}`
    const [city, uf, cep] = CITIES[index % CITIES.length]
    const email = `${ctx.slug(name)}.${ctx.slug(surname.split(' ')[0])}${index}@preciosas.dev`
    const user = await createUser.execute({
      name,
      surname,
      email,
      phone: `${11 + (index % 80)}9${pad(index, 8).slice(-8)}`,
      password: ctx.password,
      street: 'Rua das Palmeiras',
      number: 10 + index,
      neighborhood: 'Centro',
      city,
      federativeUnit: uf,
      postalCode: cep,
      country: Country.BRAZIL,
      complement: undefined
    })
    return { user, name, surname, email }
  }
  let personIndex = 100
  for (let i = 0; i < scaled(80); i++) {
    const { user, name, surname, email } = await makePerson(personIndex++)
    await updateRole.execute(
      user.id,
      { role: Role.RESELLER, status: UserStatus.ACTIVE },
      ctx.bootstrapAdmin
    )
    resellers.push({
      id: user.id,
      day0: int(120, 330),
      payload: {
        id: user.id,
        email,
        role: Role.RESELLER,
        status: UserStatus.ACTIVE,
        name: `${name} ${surname}`
      }
    })
  }
  for (let i = 0; i < scaled(12); i++) await makePerson(personIndex++) // pendentes
  for (let i = 0; i < scaled(6); i++) {
    const { user } = await makePerson(personIndex++)
    await updateRole.execute(
      user.id,
      { role: Role.RESELLER, status: UserStatus.ACTIVE },
      ctx.bootstrapAdmin
    )
    await disableUser.execute(user.id, ctx.bootstrapAdmin)
  }
  for (let i = 0; i < 5; i++) {
    const r = resellers[3 + i]
    if (r) await requestReset.execute(r.payload.email)
  }
  lap(`${resellers.length} revendedoras (e pendentes/desativadas)`)

  // ---- 2. Fornecedores e lotes ----------------------------------------------
  const suppliers = [...ctx.supplierIds]
  for (const [i, name] of SUPPLIER_NAMES.slice(0, scaled(9)).entries()) {
    suppliers.push(
      (
        await createSupplier.execute({
          name,
          phone: `1198888${pad(100 + i, 4)}`
        })
      ).id
    )
  }
  // Catálogo de modelos: tipo x estilo x acabamento (nome único por modelo).
  const catalog = new Map<string, { cat: number; cost: number }>()
  for (const [kind, cat] of KINDS) {
    for (const style of STYLES) {
      if (!chance(0.7)) continue
      const finish = choice(FINISH)
      catalog.set(`${kind} ${style} ${finish}`, {
        cat,
        cost: int(18, 160)
      })
    }
  }
  const models = [...catalog.entries()]
  const batchCount = scaled(140)
  const batchDays: number[] = []
  for (let i = 0; i < batchCount; i++) {
    batchDays.push(Math.round(340 - (i * 335) / Math.max(1, batchCount - 1)))
  }
  for (const [i, day] of batchDays.entries()) {
    const entries: {
      modelName: string
      categoryId: UUID
      quantity: number
      unitCost: string
      salePrice: string
      photoUrl: string
    }[] = []
    const picked = new Set<number>()
    const taken = new Set<string>() // categoria + sigla: o serial não pode repetir no lote
    const lines = int(5, 9)
    for (let guard = 0; picked.size < lines && guard < 200; guard++) {
      const index = int(0, models.length - 1)
      const [model, def] = models[index]
      const key = `${def.cat}-${serialAbbr(model)}`
      if (taken.has(key)) continue
      taken.add(key)
      picked.add(index)
    }
    for (const index of picked) {
      const [model, def] = models[index]
      entries.push({
        modelName: model,
        categoryId: ctx.categoryIds[def.cat],
        quantity: int(8, 36),
        unitCost: def.cost.toFixed(2),
        salePrice: (def.cost * (2 + rand() * 1.4)).toFixed(2),
        photoUrl: ctx.photo(ctx.slug(model))
      })
    }
    const arrival = ctx.daysAgo(day)
    const batch = await createBatch.execute({
      arrivalDate: arrival,
      supplierId: suppliers[i % suppliers.length],
      entries
    })
    await ds.query(`UPDATE products SET created_at = $1 WHERE batch_id = $2`, [
      arrival,
      batch.id
    ])
  }
  lap(`${batchCount} lotes`)

  // ---- 3. Romaneios -----------------------------------------------------------
  // Peças do estoque central, das lotes mais antigos para os mais novos.
  const stock: { id: UUID; day: number }[] = (
    await ds.query(
      `SELECT p.id, (CURRENT_DATE - b.arrival_date::date)::int AS day
         FROM products p JOIN batches b ON b.id = p.batch_id
        WHERE p.status = 'IN_STOCK'
        ORDER BY b.arrival_date, p.serial_number`
    )
  ).filter((p: { id: string }) => !ctx.used.has(p.id))
  // Sobra parte do estoque no centro (peças paradas há mais de 30 dias).
  const toShip = Math.floor(stock.length * 0.72)
  const shipments: { reseller: Reseller; pieces: UUID[]; day: number }[] = []
  let cursor = 0
  let turn = 0
  while (cursor < toShip) {
    const size = Math.min(int(6, 28), toShip - cursor)
    const slice = stock.slice(cursor, cursor + size)
    cursor += size
    // revendedora que já "existia" na data do lote
    const newest = Math.min(...slice.map((p) => p.day))
    // as contas de demonstração (as 3 primeiras) recebem 6x mais romaneios
    const eligible = resellers.flatMap((r, i) =>
      r.day0 >= newest - 2 ? Array(i < 3 ? 6 : 1).fill(r) : []
    )
    const reseller =
      eligible[turn++ % Math.max(1, eligible.length)] ?? resellers[0]
    shipments.push({
      reseller,
      pieces: slice.map((p) => p.id),
      day: Math.max(1, newest - int(1, 6))
    })
  }
  const pools = new Map<UUID, UUID[]>() // peças entregues, livres para vender
  const firstDay = new Map<UUID, number>()
  for (const [i, s] of shipments.entries()) {
    const recent = s.day <= 4 || i >= shipments.length - 6
    const cancelled = !recent && chance(0.03)
    const shipment = await createShipment.execute({
      resellerId: s.reseller.id,
      productIds: s.pieces
    })
    if (cancelled) {
      await updateShipment.execute(
        shipment.id,
        ShipmentStatus.CANCELLED,
        ctx.admin
      )
    } else if (!(recent && chance(0.5))) {
      await updateShipment.execute(
        shipment.id,
        ShipmentStatus.APPROVED,
        ctx.admin
      )
      if (!(recent && chance(0.5))) {
        await updateShipment.execute(
          shipment.id,
          ShipmentStatus.DELIVERED,
          ctx.admin
        )
        const pool = pools.get(s.reseller.id) ?? []
        pool.push(...s.pieces)
        pools.set(s.reseller.id, pool)
        firstDay.set(
          s.reseller.id,
          Math.max(firstDay.get(s.reseller.id) ?? 0, s.day)
        )
      }
    }
    await ds.query(`UPDATE shipments SET created_at = $1 WHERE id = $2`, [
      ctx.daysAgo(s.day),
      shipment.id
    ])
    if ((i + 1) % 100 === 0) lap(`romaneios ${i + 1}/${shipments.length}`)
  }
  lap(`${shipments.length} romaneios`)

  // Peças que as revendedoras do cenário curado já tinham em mãos e livres.
  const base: { reseller_id: UUID; id: UUID }[] = await ds.query(
    `SELECT ip.reseller_id, p.id FROM inventory_products ip
       JOIN products p ON p.id = ip.product_id
      WHERE p.status = 'ASSIGNED'`
  )
  for (const row of base) {
    if (ctx.used.has(row.id)) continue
    const pool = pools.get(row.reseller_id) ?? []
    if (!pool.includes(row.id)) pool.push(row.id)
    pools.set(row.reseller_id, pool)
  }
  const take = (resellerId: UUID, n: number): UUID[] | undefined => {
    const pool = pools.get(resellerId)
    if (!pool || pool.length < n) return undefined
    // sorteia posições para não vender sempre as primeiras
    const out: UUID[] = []
    for (let i = 0; i < n; i++) {
      out.push(pool.splice(int(0, pool.length - 1), 1)[0])
    }
    return out
  }

  // ---- 4. Clientes -------------------------------------------------------------
  const customers = new Map<UUID, UUID[]>()
  let phoneSeq = 0
  for (const r of resellers) {
    const list: UUID[] = []
    const howMany = resellers.indexOf(r) < 3 ? int(120, 200) : int(25, 70)
    for (let i = 0; i < howMany; i++) {
      const customer = await createCustomer.execute(
        {
          name: `${choice(FIRST)} ${choice(LAST)} ${choice(LAST)}`,
          phone: `${11 + (phoneSeq % 80)}98${pad(phoneSeq++, 7)}`
        },
        r.payload
      )
      list.push(customer.id)
    }
    customers.set(r.id, list)
  }
  lap(`${[...customers.values()].reduce((a, l) => a + l.length, 0)} clientes`)

  // ---- 5. Vendas ---------------------------------------------------------------
  const { CASH, PIX, CREDIT, DEBIT } = PaymentMethod
  let sales = 0
  const targetSales = scaled(7000)
  // há quem venda mais; as contas de demonstração vendem bastante
  const weights = resellers.map(
    (_, i) => (0.4 + rand() * 1.6) * (i < 3 ? 6 : 1)
  )
  const weightSum = weights.reduce((a, b) => a + b, 0)
  while (sales < targetSales) {
    let pickAt = rand() * weightSum
    let index = 0
    while (index < weights.length - 1 && pickAt > weights[index]) {
      pickAt -= weights[index++]
    }
    const r = resellers[index]
    const qty = chance(0.55) ? 1 : chance(0.7) ? 2 : 3
    const productIds = take(r.id, qty)
    if (!productIds) {
      // revendedora sem peças livres: tenta outra; encerra se todas secaram
      if ([...pools.values()].every((p) => p.length < 3)) break
      continue
    }
    const since = Math.max(3, firstDay.get(r.id) ?? 60)
    const day = Math.round(since * Math.pow(rand(), 1.25)) // mais recentes pesam mais
    const roll = rand()
    const installments = roll < 0.3 ? int(2, 6) : 1
    const method =
      installments > 1 ? CREDIT : choice([CASH, PIX, PIX, DEBIT, CREDIT])
    const pendingNow = day <= 10 && chance(0.4)
    const customerList = customers.get(r.id) ?? []
    const sale = await createSale.execute(
      {
        productIds,
        saleDate: ctx.daysAgo(day),
        paymentMethod: method,
        numberInstallments: installments,
        installmentsInterval: installments > 1 ? 30 : 0,
        customerId: choice(customerList)
      },
      r.payload
    )
    if (!pendingNow) {
      await confirmSale.execute(sale.id, r.payload)
      if (installments > 1) {
        const paid = int(0, Math.min(installments - 1, Math.floor(day / 30)))
        // `installmentNumber` é quantas parcelas pagar de uma vez
        if (paid > 0) {
          await payInstallments.execute(
            sale.id,
            { installmentNumber: paid },
            r.payload
          )
        }
        if (day > 35 && chance(0.25)) {
          await updateSaleStatus.execute(
            sale.id,
            { status: SaleStatus.INSTALLMENTS_OVERDUE },
            r.payload
          )
        }
      }
      if (chance(0.04)) {
        await updateSaleStatus.execute(
          sale.id,
          { status: SaleStatus.CANCELLED },
          r.payload
        )
      }
    } else if (chance(0.2)) {
      await updateSaleStatus.execute(
        sale.id,
        { status: SaleStatus.CANCELLED },
        r.payload
      )
    }
    sales++
    if (sales % 250 === 0) lap(`vendas ${sales}/${targetSales}`)
  }
  lap(`${sales} vendas`)

  // ---- 6. Devoluções --------------------------------------------------------------
  let returns = 0
  const targetReturns = scaled(320)
  for (
    let guard = 0;
    returns < targetReturns && guard < targetReturns * 5;
    guard++
  ) {
    const r = choice(resellers)
    const items = take(r.id, int(1, 4))
    if (!items) continue
    const day = int(1, Math.max(2, firstDay.get(r.id) ?? 60))
    const roll = rand()
    const ret = await createReturn.execute(
      { resellerId: r.id, items },
      r.payload
    )
    if (roll > 0.2) {
      await updateReturn.execute(ret.id, ReturnStatus.APPROVED, ctx.admin)
      if (roll > 0.5) {
        await updateReturn.execute(ret.id, ReturnStatus.RETURNED, ctx.admin)
      }
    }
    await ds.query(`UPDATE returns SET created_at = $1 WHERE id = $2`, [
      ctx.daysAgo(day),
      ret.id
    ])
    returns++
  }
  lap(`${returns} devoluções`)

  // ---- 7. Transferências ------------------------------------------------------------
  let transfers = 0
  const targetTransfers = scaled(260)
  for (
    let guard = 0;
    transfers < targetTransfers && guard < targetTransfers * 5;
    guard++
  ) {
    const from = choice(resellers)
    const to = choice(resellers)
    if (from.id === to.id) continue
    const productIds = take(from.id, int(1, 3))
    if (!productIds) continue
    const t = await createTransfer.execute(
      {
        productIds,
        fromResellerId: from.id,
        toResellerId: to.id,
        transferDate: ctx.daysAgo(int(1, 150))
      },
      ctx.admin
    )
    const roll = rand()
    if (roll > 0.3) {
      await updateTransfer.execute(
        t.id,
        { status: OwnershipTransferStatus.APPROVED },
        ctx.admin
      )
      if (roll > 0.5) {
        await updateTransfer.execute(
          t.id,
          { status: OwnershipTransferStatus.FINISHED },
          ctx.admin
        )
      }
    }
    transfers++
  }
  lap(`${transfers} transferências`)
}
