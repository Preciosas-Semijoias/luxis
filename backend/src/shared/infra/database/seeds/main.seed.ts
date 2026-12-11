/**
 * Seed de cenários para DESENVOLVIMENTO.
 *
 * - Zera todas as tabelas de dados (menos `migrations`) e recria o cenário;
 *   por isso é idempotente e RECUSA rodar em produção.
 * - Tudo é montado pelos casos de uso reais, para respeitar as regras de
 *   negócio. Única exceção: datas de criação (romaneios, devoluções, peças,
 *   pedidos de senha) são ajustadas por SQL, porque os casos de uso gravam
 *   "agora" e queremos histórico espalhado nos últimos ~90 dias.
 *
 * Depois do cenário curado, roda a fase de volume (`bulk.seed.ts`); controle
 * por `SEED_SCALE=small|large` (padrão large) e `SEED_FACTOR`.
 *
 * Uso: `npm run seed:dev`  (ou `npm run seed:dev:dist` com o código compilado)
 */
import { NestFactory } from '@nestjs/core'
import { DataSource } from 'typeorm'
import { UUID } from 'crypto'
import { SeedsModule } from '@/shared/infra/database/seeds/seeds.module'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CreateUserUseCase } from '@/modules/user/application/use-cases/create-user.use-case'
import { UpdateUserRoleUseCase } from '@/modules/user/application/use-cases/update-user-role.use-case'
import { DisableUserUseCase } from '@/modules/user/application/use-cases/disable-user.use-case'
import { CreateSupplierUseCase } from '@/modules/supplier/application/use-cases/create-supplier.use-case'
import { CreateCategoryUseCase } from '@/modules/category/application/use-cases/create-category.use-case'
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
import { ApprovePasswordResetRequestUseCase } from '@/modules/auth/application/use-cases/approve-password-reset-request.use-case'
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
import { bulkFactor, seedBulk } from '@/shared/infra/database/seeds/bulk.seed'
import { seedQuality } from '@/shared/infra/database/seeds/quality.seed'
import {
  buildSpecsSeedUseCases,
  seedSpecs
} from '@/shared/infra/database/seeds/specs.seed'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { CancelQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/cancel-quality-occurrence.use-case'
import { DiscardQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/discard-quality-occurrence.use-case'
import { CreateSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/create-supplier-dispatch.use-case'
import { AddOccurrencesToDispatchUseCase } from '@/modules/quality/application/use-cases/add-occurrences-to-dispatch.use-case'
import { SendSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/send-supplier-dispatch.use-case'
import { ResolveDispatchItemUseCase } from '@/modules/quality/application/use-cases/resolve-dispatch-item.use-case'
import { CloseSupplierDispatchUseCase } from '@/modules/quality/application/use-cases/close-supplier-dispatch.use-case'
import { seedCatalog } from '@/shared/infra/database/seeds/catalog.seed'
import { seedCartRules } from '@/shared/infra/database/seeds/cart-rule.seed'
import { seedCampaign } from '@/shared/infra/database/seeds/campaign.seed'
import { seedPromotions } from '@/shared/infra/database/seeds/promotion.seed'
import { seedAccounts } from '@/shared/infra/database/seeds/accounts.seed'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'
import { createCpfVault } from '@/shared/infra/crypto/cpf-vault.factory'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'

export const DEV_PASSWORD = 'Preciosas@2026dev'

const photo = (slug: string) => `https://picsum.photos/seed/${slug}/600/600.jpg`

/** Data "há n dias", ao meio-dia (evita virar o dia por fuso). */
const daysAgo = (n: number): Date => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(12, 0, 0, 0)
  return d
}

interface PersonDef {
  key: string
  name: string
  surname: string
  email: string
  phone: string
  city: string
  uf: FederativeUnit
  cep: string
}

const PEOPLE: PersonDef[] = [
  {
    key: 'admin',
    name: 'Helena',
    surname: 'Albuquerque',
    email: 'admin@preciosas.dev',
    phone: '11990000001',
    city: 'São Paulo',
    uf: FederativeUnit.SP,
    cep: '01310100'
  },
  {
    key: 'suporte',
    name: 'Ricardo',
    surname: 'Tavares',
    email: 'suporte@preciosas.dev',
    phone: '11990000002',
    city: 'São Paulo',
    uf: FederativeUnit.SP,
    cep: '01310200'
  },
  {
    key: 'marina',
    name: 'Marina',
    surname: 'Couto',
    email: 'marina@preciosas.dev',
    phone: '19991110001',
    city: 'Campinas',
    uf: FederativeUnit.SP,
    cep: '13010000'
  },
  {
    key: 'renata',
    name: 'Renata',
    surname: 'Figueiredo',
    email: 'renata@preciosas.dev',
    phone: '21992220002',
    city: 'Rio de Janeiro',
    uf: FederativeUnit.RJ,
    cep: '20040020'
  },
  {
    key: 'julia',
    name: 'Júlia',
    surname: 'Nogueira',
    email: 'julia@preciosas.dev',
    phone: '31993330003',
    city: 'Belo Horizonte',
    uf: FederativeUnit.MG,
    cep: '30130010'
  },
  {
    key: 'camila',
    name: 'Camila',
    surname: 'Duarte',
    email: 'camila@preciosas.dev',
    phone: '41994440004',
    city: 'Curitiba',
    uf: FederativeUnit.PR,
    cep: '80010000'
  },
  {
    key: 'patricia',
    name: 'Patrícia',
    surname: 'Lopes',
    email: 'patricia@preciosas.dev',
    phone: '51995550005',
    city: 'Porto Alegre',
    uf: FederativeUnit.RS,
    cep: '90010000'
  }
]

const CUSTOMERS: Record<string, [string, string][]> = {
  marina: [
    ['Ana Beatriz Moreira', '19987651001'],
    ['Cláudia Ribeiro', '19987651002'],
    ['Fernanda Lima', '19987651003'],
    ['Luciana Barros', '19987651004'],
    ['Sônia Magalhães', '19987651005'],
    ['Tatiane Cardoso', '19987651006']
  ],
  renata: [
    ['Adriana Pacheco', '21987652001'],
    ['Bianca Siqueira', '21987652002'],
    ['Débora Teixeira', '21987652003'],
    ['Elaine Monteiro', '21987652004'],
    ['Gabriela Fontes', '21987652005'],
    ['Heloísa Azevedo', '21987652006']
  ],
  julia: [
    ['Isabela Rocha', '31987653001'],
    ['Joana Carvalho', '31987653002'],
    ['Karina Mendes', '31987653003'],
    ['Larissa Pires', '31987653004'],
    ['Mônica Andrade', '31987653005'],
    ['Natália Freitas', '31987653006']
  ]
}

interface EntryDef {
  model: string
  cat: number
  qty: number
  cost: string
  price: string
}

const CATEGORIES = [
  ['Brincos', 'Brincos de semijoia'],
  ['Colares', 'Colares de semijoia'],
  ['Anéis', 'Anéis de semijoia'],
  ['Pulseiras', 'Pulseiras de semijoia']
]

const SUPPLIERS = [
  ['Ouro Real Folheados', '11988880001'],
  ['Brilho do Vale Semijoias', '12988880002'],
  ['Atelier Cristal', '47988880003']
]

const BATCHES: { day: number; supplier: number; entries: EntryDef[] }[] = [
  {
    day: 88,
    supplier: 0,
    entries: [
      {
        model: 'Anel Solitário Zircônia',
        cat: 2,
        qty: 6,
        cost: '58.00',
        price: '129.90'
      },
      {
        model: 'Brinco Argola Dourada',
        cat: 0,
        qty: 8,
        cost: '32.00',
        price: '79.90'
      },
      {
        model: 'Colar Ponto de Luz',
        cat: 1,
        qty: 6,
        cost: '45.00',
        price: '109.90'
      },
      {
        model: 'Pulseira Riviera',
        cat: 3,
        qty: 5,
        cost: '70.00',
        price: '159.90'
      }
    ]
  },
  {
    day: 62,
    supplier: 1,
    entries: [
      {
        model: 'Anel Navete Cravejado',
        cat: 2,
        qty: 5,
        cost: '52.00',
        price: '119.90'
      },
      {
        model: 'Brinco Gota Cristal',
        cat: 0,
        qty: 6,
        cost: '38.00',
        price: '94.90'
      },
      {
        model: 'Colar Coração Vazado',
        cat: 1,
        qty: 5,
        cost: '60.00',
        price: '139.90'
      },
      {
        model: 'Pulseira Veneziana',
        cat: 3,
        qty: 5,
        cost: '48.00',
        price: '99.90'
      }
    ]
  },
  {
    day: 20,
    supplier: 2,
    entries: [
      {
        model: 'Anel Ajustável Flor',
        cat: 2,
        qty: 4,
        cost: '35.00',
        price: '84.90'
      },
      {
        model: 'Brinco Pérola Cultivada',
        cat: 0,
        qty: 5,
        cost: '42.00',
        price: '99.90'
      },
      {
        model: 'Colar Medalha Nossa Senhora',
        cat: 1,
        qty: 3,
        cost: '66.00',
        price: '149.90'
      },
      {
        model: 'Pulseira Berloque',
        cat: 3,
        qty: 4,
        cost: '55.00',
        price: '129.90'
      }
    ]
  }
]

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')

type AppContext = Awaited<
  ReturnType<typeof NestFactory.createApplicationContext>
>

async function bootstrap() {
  if (process.env.NODE_ENV === 'production') {
    console.error(
      'seed:dev RECUSADO: NODE_ENV=production. Este script apaga todos os dados.'
    )
    process.exit(1)
  }

  const app = await NestFactory.createApplicationContext(SeedsModule, {
    logger: ['error', 'warn']
  })
  try {
    if (app.get(AppConfigService).isProduction()) {
      throw new Error('seed:dev recusado em produção.')
    }
    await run(app)
  } catch (error) {
    console.error('Erro ao rodar o seed de desenvolvimento:', error)
    process.exitCode = 1
  } finally {
    await app.close()
  }
}

async function run(app: AppContext) {
  const ds = app.get(DataSource)

  // ---- 0. Zera as tabelas de dados ---------------------------------------
  const tables: { tablename: string }[] = await ds.query(
    // site_settings fica de fora: é configuração da administradora (linha única)
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('migrations', 'site_settings')`
  )
  if (tables.length > 0) {
    await ds.query(
      `TRUNCATE TABLE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`
    )
  }
  console.log(`Tabelas zeradas: ${tables.length}`)
  // garante a linha única de configurações do site sem sobrescrever edições
  await ds.query(
    `INSERT INTO site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`
  )

  const createUser = app.get(CreateUserUseCase)
  const updateRole = app.get(UpdateUserRoleUseCase)
  const disableUser = app.get(DisableUserUseCase)
  const createSupplier = app.get(CreateSupplierUseCase)
  const createCategory = app.get(CreateCategoryUseCase)
  const createBatch = app.get(CreateBatchUseCase)
  const createShipment = app.get(CreateShipmentUseCase)
  const updateShipment = app.get(UpdateStatusShipmentUseCase)
  const createCustomer = app.get(CreateCustomerUseCase)
  const createSale = app.get(CreateSaleUseCase)
  const confirmSale = app.get(ConfirmSaleUseCase)
  const payInstallments = app.get(MarkInstallmentPaidUseCase)
  const updateSaleStatus = app.get(UpdateSaleStatusUseCase)
  const createReturn = app.get(CreateReturnUseCase)
  const updateReturn = app.get(UpdateReturnStatusUseCase)
  const createTransfer = app.get(CreateOwnershipTransferUseCase)
  const updateTransfer = app.get(UpdateStatusOwnershipTransferUseCase)
  const requestReset = app.get(RequestPasswordResetUseCase)
  const approveReset = app.get(ApprovePasswordResetRequestUseCase)

  // ---- 1. Usuárias ---------------------------------------------------------
  const ids: Record<string, UUID> = {}
  const payloads: Record<string, UserPayload> = {}
  const bootstrapAdmin: UserPayload = {
    id: '00000000-0000-4000-8000-000000000000' as UUID,
    email: 'bootstrap@preciosas.dev',
    role: Role.ADMIN,
    status: UserStatus.ACTIVE,
    name: 'Bootstrap'
  }
  const roleOf: Record<string, Role | undefined> = {
    admin: Role.ADMIN,
    suporte: Role.ASSISTANT,
    marina: Role.RESELLER,
    renata: Role.RESELLER,
    julia: Role.RESELLER,
    patricia: Role.RESELLER
    // camila: sem papel -> cadastro pendente de aprovação
  }
  for (const [i, p] of PEOPLE.entries()) {
    const user = await createUser.execute({
      name: p.name,
      surname: p.surname,
      email: p.email,
      phone: p.phone,
      password: DEV_PASSWORD,
      street: 'Rua das Acácias',
      number: 100 + i,
      neighborhood: 'Centro',
      city: p.city,
      federativeUnit: p.uf,
      postalCode: p.cep,
      country: Country.BRAZIL,
      complement: undefined
    })
    ids[p.key] = user.id
    const role = roleOf[p.key]
    if (role) {
      await updateRole.execute(
        user.id,
        { role, status: UserStatus.ACTIVE },
        bootstrapAdmin
      )
      payloads[p.key] = {
        id: user.id,
        email: p.email,
        role,
        status: UserStatus.ACTIVE,
        name: `${p.name} ${p.surname}`
      }
    }
  }
  await disableUser.execute(ids.patricia, bootstrapAdmin)
  const admin = payloads.admin
  const resellers = ['marina', 'renata', 'julia']

  // Pedidos de "esqueci a senha": renata (pendente) e julia (aprovado)
  const resetRenata = await requestReset.execute('renata@preciosas.dev')
  const resetJulia = await requestReset.execute('julia@preciosas.dev')
  await approveReset.execute(String(resetJulia.id))
  await ds.query(
    `UPDATE password_reset_requests SET created_at = $1 WHERE id = $2`,
    [daysAgo(1), resetRenata.id]
  )
  await ds.query(
    `UPDATE password_reset_requests SET created_at = $1, approved_at = $2 WHERE id = $3`,
    [daysAgo(6), daysAgo(5), resetJulia.id]
  )

  // ---- 2. Fornecedores, categorias, lotes ----------------------------------
  const supplierIds: UUID[] = []
  for (const [name, phone] of SUPPLIERS) {
    supplierIds.push((await createSupplier.execute({ name, phone })).id)
  }
  const categoryIds: UUID[] = []
  for (const [name, description] of CATEGORIES) {
    categoryIds.push((await createCategory.execute({ name, description })).id)
  }
  for (const b of BATCHES) {
    const arrival = daysAgo(b.day)
    const batch = await createBatch.execute({
      arrivalDate: arrival,
      supplierId: supplierIds[b.supplier],
      entries: b.entries.map((e) => ({
        modelName: e.model,
        categoryId: categoryIds[e.cat],
        quantity: e.qty,
        unitCost: e.cost,
        salePrice: e.price,
        photoUrl: photo(slug(e.model))
      }))
    })
    // peças nascem "hoje"; alinhamos com a chegada do lote
    await ds.query(`UPDATE products SET created_at = $1 WHERE batch_id = $2`, [
      arrival,
      batch.id
    ])
  }

  // ---- helpers de seleção de peças ----------------------------------------
  const used = new Set<string>()
  const pick = async (
    sql: string,
    params: unknown[],
    n: number
  ): Promise<UUID[]> => {
    const rows: { id: UUID }[] = await ds.query(sql, params)
    const chosen = rows.filter((r) => !used.has(r.id)).slice(0, n)
    if (chosen.length < n) {
      throw new Error(
        `Seed: faltam peças (pedido ${n}, achei ${chosen.length})`
      )
    }
    for (const c of chosen) used.add(c.id)
    return chosen.map((c) => c.id)
  }
  // round-robin entre modelos para variar as peças escolhidas
  const RR = `row_number() OVER (PARTITION BY p.model_id ORDER BY p.serial_number)`
  const fromCentral = (batchIdx: number, n: number) =>
    pick(
      `SELECT p.id, ${RR} AS rn FROM products p
         JOIN batches b ON b.id = p.batch_id
        WHERE p.status = 'IN_STOCK'
          AND b.id = (SELECT id FROM batches ORDER BY arrival_date OFFSET $1 LIMIT 1)
        ORDER BY rn, p.serial_number`,
      [batchIdx],
      n
    )
  const fromReseller = (resellerKey: string, n: number) =>
    pick(
      `SELECT p.id, ${RR} AS rn FROM inventory_products ip
         JOIN products p ON p.id = ip.product_id
         JOIN batches b ON b.id = p.batch_id
        WHERE ip.reseller_id = $1 AND p.status = 'ASSIGNED'
        ORDER BY b.arrival_date, rn, p.serial_number`,
      [ids[resellerKey]],
      n
    )

  // ---- 3. Romaneios --------------------------------------------------------
  // [revendedora, dias atrás, lote, qtd, status final]
  const shipmentPlan: [string, number, number, number, ShipmentStatus][] = [
    ['marina', 80, 0, 8, ShipmentStatus.DELIVERED],
    ['renata', 78, 0, 6, ShipmentStatus.DELIVERED],
    ['julia', 75, 0, 5, ShipmentStatus.DELIVERED],
    ['marina', 55, 1, 5, ShipmentStatus.DELIVERED],
    ['renata', 52, 1, 5, ShipmentStatus.DELIVERED],
    ['julia', 50, 1, 4, ShipmentStatus.DELIVERED],
    ['marina', 30, 1, 3, ShipmentStatus.CANCELLED],
    ['marina', 15, 2, 4, ShipmentStatus.DELIVERED],
    ['renata', 10, 2, 4, ShipmentStatus.DELIVERED],
    ['renata', 3, 2, 2, ShipmentStatus.APPROVED],
    ['julia', 1, 2, 3, ShipmentStatus.PENDING]
  ]
  for (const [who, day, batchIdx, qty, finalStatus] of shipmentPlan) {
    const pieces = await fromCentral(batchIdx, qty)
    const shipment = await createShipment.execute({
      resellerId: ids[who],
      productIds: pieces
    })
    if (finalStatus === ShipmentStatus.CANCELLED) {
      await updateShipment.execute(shipment.id, ShipmentStatus.CANCELLED, admin)
    } else if (finalStatus !== ShipmentStatus.PENDING) {
      await updateShipment.execute(shipment.id, ShipmentStatus.APPROVED, admin)
      if (finalStatus === ShipmentStatus.DELIVERED) {
        await updateShipment.execute(
          shipment.id,
          ShipmentStatus.DELIVERED,
          admin
        )
        // entregues: passam ao inventário da revendedora, ficam livres
        // para vendas/devoluções/transferências
        for (const id of pieces) used.delete(id)
      }
    }
    await ds.query(`UPDATE shipments SET created_at = $1 WHERE id = $2`, [
      daysAgo(day),
      shipment.id
    ])
  }

  // ---- 4. Clientes na carteira ---------------------------------------------
  const customers: Record<string, UUID[]> = {}
  for (const r of resellers) {
    customers[r] = []
    for (const [name, phone] of CUSTOMERS[r]) {
      const customer = await createCustomer.execute(
        { name, phone },
        payloads[r]
      )
      customers[r].push(customer.id)
    }
  }

  // ---- 5. Vendas -------------------------------------------------------------
  interface SaleOpts {
    day: number
    qty: number
    method: PaymentMethod
    installments?: number
    interval?: number
    confirm?: boolean
    pay?: number
    status?: SaleStatus
  }
  const cursor: Record<string, number> = {}
  const sell = async (who: string, o: SaleOpts) => {
    const seller = payloads[who]
    const fromAdmin = who === 'admin'
    cursor[who] = (cursor[who] ?? 0) + 1
    const customerId = fromAdmin
      ? customers.marina[0]
      : customers[who][cursor[who] % customers[who].length]
    const productIds = fromAdmin
      ? await fromCentral(0, o.qty)
      : await fromReseller(who, o.qty)
    const sale = await createSale.execute(
      {
        productIds,
        saleDate: daysAgo(o.day),
        paymentMethod: o.method,
        numberInstallments: o.installments ?? 1,
        installmentsInterval: o.interval ?? 0,
        customerId
      },
      seller
    )
    if (o.confirm) await confirmSale.execute(sale.id, seller)
    if (o.pay) {
      await payInstallments.execute(
        sale.id,
        { installmentNumber: o.pay },
        seller
      )
    }
    if (o.status) {
      await updateSaleStatus.execute(sale.id, { status: o.status }, seller)
    }
  }

  const { CASH, PIX, CREDIT, DEBIT } = PaymentMethod
  const parcelado = (installments: number, interval = 30) => ({
    method: CREDIT,
    installments,
    interval
  })
  // Marina
  await sell('marina', { day: 70, qty: 2, method: CASH, confirm: true })
  await sell('marina', { day: 60, qty: 1, method: PIX, confirm: true })
  await sell('marina', {
    day: 45,
    qty: 3,
    ...parcelado(3),
    confirm: true,
    pay: 1
  })
  await sell('marina', {
    day: 35,
    qty: 2,
    ...parcelado(4),
    confirm: true,
    status: SaleStatus.INSTALLMENTS_OVERDUE
  })
  await sell('marina', {
    day: 20,
    qty: 2,
    method: DEBIT,
    confirm: true,
    status: SaleStatus.CANCELLED
  })
  await sell('marina', {
    day: 12,
    qty: 1,
    method: PIX,
    status: SaleStatus.CANCELLED
  })
  await sell('marina', { day: 5, qty: 1, method: PIX })
  await sell('marina', { day: 2, qty: 2, ...parcelado(2) })
  // Renata
  await sell('renata', { day: 65, qty: 2, method: CASH, confirm: true })
  await sell('renata', {
    day: 50,
    qty: 2,
    ...parcelado(3),
    confirm: true,
    pay: 3
  })
  await sell('renata', {
    day: 40,
    qty: 2,
    ...parcelado(2),
    confirm: true,
    status: SaleStatus.INSTALLMENTS_OVERDUE
  })
  await sell('renata', { day: 8, qty: 1, method: PIX, confirm: true })
  await sell('renata', { day: 3, qty: 1, ...parcelado(2) })
  // Júlia
  await sell('julia', { day: 58, qty: 1, method: CASH, confirm: true })
  await sell('julia', {
    day: 30,
    qty: 2,
    ...parcelado(2),
    confirm: true,
    pay: 1
  })
  await sell('julia', { day: 10, qty: 1, ...parcelado(3, 15), confirm: true })
  await sell('julia', { day: 1, qty: 1, method: PIX })
  // Admin vendendo direto do estoque central (peça de lote antigo)
  await sell('admin', { day: 25, qty: 1, method: PIX, confirm: true })

  // ---- 6. Devoluções ---------------------------------------------------------
  const makeReturn = async (
    who: string,
    day: number,
    qty: number,
    finalStatus: ReturnStatus
  ) => {
    const items = await fromReseller(who, qty)
    const ret = await createReturn.execute(
      { resellerId: ids[who], items },
      payloads[who]
    )
    if (finalStatus !== ReturnStatus.PENDING) {
      await updateReturn.execute(ret.id, ReturnStatus.APPROVED, admin)
    }
    if (finalStatus === ReturnStatus.RETURNED) {
      await updateReturn.execute(ret.id, ReturnStatus.RETURNED, admin)
    }
    await ds.query(`UPDATE returns SET created_at = $1 WHERE id = $2`, [
      daysAgo(day),
      ret.id
    ])
  }
  await makeReturn('renata', 28, 2, ReturnStatus.RETURNED)
  await makeReturn('julia', 6, 1, ReturnStatus.APPROVED)
  await makeReturn('marina', 2, 1, ReturnStatus.PENDING)

  // ---- 7. Transferências -----------------------------------------------------
  const makeTransfer = async (
    from: string,
    to: string,
    day: number,
    finalStatus: OwnershipTransferStatus
  ) => {
    const [productId] = await fromReseller(from, 1)
    const t = await createTransfer.execute(
      {
        productIds: [productId],
        fromResellerId: ids[from],
        toResellerId: ids[to],
        transferDate: daysAgo(day)
      },
      admin
    )
    if (finalStatus !== OwnershipTransferStatus.PENDING) {
      await updateTransfer.execute(
        t.id,
        { status: OwnershipTransferStatus.APPROVED },
        admin
      )
      await updateTransfer.execute(t.id, { status: finalStatus }, admin)
    }
  }
  await makeTransfer('renata', 'julia', 25, OwnershipTransferStatus.FINISHED)
  await makeTransfer('marina', 'julia', 1, OwnershipTransferStatus.PENDING)

  // ---- 8. Volume (padrão; `SEED_SCALE=small` pula) -------------------------
  const factor = bulkFactor()
  if (factor > 0) {
    await seedBulk(
      {
        get: (token) => app.get(token),
        ds,
        password: DEV_PASSWORD,
        admin,
        bootstrapAdmin,
        baseResellers: resellers.map((key) => ({
          id: ids[key],
          payload: payloads[key]
        })),
        used,
        supplierIds,
        categoryIds,
        photo,
        slug,
        daysAgo
      },
      factor
    )
  }

  // ---- 8b. Qualidade: ocorrências e remessas ao fornecedor (parte 2) ----------
  // Pelos casos de uso reais; só as datas são ajustadas por SQL. O fornecedor
  // 2 (Atelier Cristal) fica sem ocorrências de propósito.
  const quality = await seedQuality({
    ds,
    userId: admin.id,
    supplierIds,
    daysAgo,
    openOccurrence: app.get(OpenQualityOccurrenceUseCase),
    cancelOccurrence: app.get(CancelQualityOccurrenceUseCase),
    discardOccurrence: app.get(DiscardQualityOccurrenceUseCase),
    createDispatch: app.get(CreateSupplierDispatchUseCase),
    addOccurrences: app.get(AddOccurrencesToDispatchUseCase),
    sendDispatch: app.get(SendSupplierDispatchUseCase),
    resolveItem: app.get(ResolveDispatchItemUseCase),
    closeDispatch: app.get(CloseSupplierDispatchUseCase)
  })
  console.log(
    quality.skipped
      ? `  ${quality.skipped}`
      : `  qualidade: ${quality.occurrences} ocorrências em ${quality.dispatches} remessas (+ avulsas)`
  )

  // ---- 8c. Especificações: combinado e conferência da chegada (parte 2b) -----
  // Pelos casos de uso reais, depois da qualidade (a ocorrência fora do
  // combinado usa o mesmo `open`). Fora dos modelos do catálogo de exemplo.
  const specs = await seedSpecs({
    ds,
    userId: admin.id,
    supplierIds,
    daysAgo,
    ...buildSpecsSeedUseCases(ds, app.get(OpenQualityOccurrenceUseCase))
  })
  console.log(
    specs.skipped
      ? `  ${specs.skipped}`
      : `  especificações: ${specs.items} itens conferidos, ${specs.pieceWeights} pesos por peça, ${specs.occurrences} ocorrências fora do combinado`
  )

  // ---- 9. Catálogo de exemplo (publicados, destaques, galerias) ---------------
  // Imagens placeholder; as fotos reais da marca (H6) substituem.
  await seedCatalog({
    ds,
    repository: app.get<ProductModelRepository>('ProductModelRepository'),
    categoryIds
  })

  // ---- 10. Contas de clientes e pedidos (CPF cifrado, termos, carteira N:N, roteamento) ----
  const config = app.get(AppConfigService)
  const accounts = await seedAccounts({
    ds,
    hasher: new CpfHasher(config.getCpfHashKey()),
    vault: createCpfVault({
      provider: config.getCpfVaultProvider(),
      isProduction: config.isProduction(),
      vaultKey: config.getCpfVaultKey(),
      kmsKeyId: config.getCpfKmsKeyId(),
      region: config.getAwsRegion()
    })
  })
  console.log(
    `  contas de clientes: ${accounts.accounts} · orders: ${accounts.orders} · revendedoras no roteamento: ${accounts.optIn}`
  )

  // ---- 11. Promoções de exemplo (ativa com limite, agendada, encerrada, percentual) ----
  const promotions = await seedPromotions(ds)
  console.log(
    promotions.skipped
      ? `  ${promotions.skipped}`
      : `  promoções: ${promotions.promotions} (ativa e percentual agora, uma agendada, uma encerrada)`
  )

  // ---- 12. Regras de carrinho (cupom limitado, faixas, X leve Y, combo, primeira compra, encerrada, agendada) ----
  const cartRules = await seedCartRules(ds)
  console.log(
    cartRules.skipped
      ? `  ${cartRules.skipped}`
      : `  regras de carrinho: ${cartRules.rules} (cupons NATAL10 e BEMVINDA15, faixas, compre 2 leve 1, combo, uma encerrada, uma agendada)`
  )

  // ---- 13. Campanha de exemplo (agendada para depois do fim do ano seguinte) ----
  const campaign = await seedCampaign(ds)
  console.log(
    campaign.skipped
      ? `  ${campaign.skipped}`
      : '  campanha de exemplo: 1 (agendada, não afeta o site)'
  )

  await printSummary(ds)
}

async function printSummary(ds: DataSource) {
  const count = async (sql: string) =>
    (await ds.query(sql)) as { k: string; n: string }[]
  const fmt = (rows: { k: string; n: string }[]) =>
    rows.map((r) => `${r.k}=${r.n}`).join('  ')

  console.log('\n=========== SEED DE DESENVOLVIMENTO CONCLUÍDO ===========')
  console.log(`Senha de todas as usuárias: ${DEV_PASSWORD}`)
  const users: { email: string; role: string; status: string }[] =
    await ds.query(
      `SELECT email, role, status FROM users WHERE email LIKE '%@preciosas.dev' AND email NOT SIMILAR TO '%[0-9]+@preciosas.dev' ORDER BY role, email`
    )
  console.log('\nUsuárias com nome fixo (login rápido):')
  for (const u of users) {
    console.log(`  ${u.email.padEnd(22)} ${u.role.padEnd(10)} ${u.status}`)
  }
  const sections: [string, string][] = [
    [
      'Peças',
      `SELECT status k, count(*) n FROM products GROUP BY status ORDER BY 1`
    ],
    [
      'Romaneios',
      `SELECT status k, count(*) n FROM shipments GROUP BY status ORDER BY 1`
    ],
    [
      'Vendas',
      `SELECT status k, count(*) n FROM sales GROUP BY status ORDER BY 1`
    ],
    [
      'Devoluções',
      `SELECT status k, count(*) n FROM returns GROUP BY status ORDER BY 1`
    ],
    [
      'Transferências',
      `SELECT status k, count(*) n FROM ownership_transfers GROUP BY status ORDER BY 1`
    ],
    [
      'Pedidos de senha',
      `SELECT status k, count(*) n FROM password_reset_requests GROUP BY status ORDER BY 1`
    ],
    [
      'Usuárias',
      `SELECT role || '/' || status k, count(*) n FROM users GROUP BY 1 ORDER BY 1`
    ],
    [
      'Clientes (por status)',
      `SELECT status k, count(*) n FROM customers GROUP BY status ORDER BY 1`
    ],
    [
      'Orders',
      `SELECT status || '/' || assigned_by k, count(*) n FROM orders GROUP BY 1 ORDER BY 1`
    ],
    [
      'Ocorrências de qualidade',
      `SELECT status || '/' || coalesce(outcome::text, '-') k, count(*) n FROM quality_occurrences GROUP BY 1 ORDER BY 1`
    ],
    [
      'Especificações (combinados, conferências, ocorrências fora do combinado)',
      `SELECT 'combinados' k, count(*) n FROM model_supplier_specs UNION ALL
       SELECT 'conferências', count(*) FROM batch_item_specs UNION ALL
       SELECT 'fora do combinado', count(*) FROM quality_occurrences WHERE reason = 'OUT_OF_SPEC'`
    ],
    [
      'Remessas ao fornecedor',
      `SELECT status k, count(*) n FROM supplier_dispatches GROUP BY 1 ORDER BY 1`
    ],
    [
      'Cadastros',
      `SELECT 'fornecedores' k, count(*) n FROM suppliers UNION ALL
       SELECT 'categorias', count(*) FROM categories UNION ALL
       SELECT 'modelos', count(*) FROM product_models UNION ALL
       SELECT 'modelos publicados', count(*) FROM product_models WHERE published_at IS NOT NULL UNION ALL
       SELECT 'destaques', count(*) FROM product_models WHERE is_featured UNION ALL
       SELECT 'lotes', count(*) FROM batches UNION ALL
       SELECT 'clientes', count(*) FROM customers`
    ]
  ]
  for (const [title, sql] of sections) {
    console.log(`\n${title}: ${fmt(await count(sql))}`)
  }
  const aged: { n: string }[] = await ds.query(
    `SELECT count(*) n FROM products p JOIN batches b ON b.id = p.batch_id
      WHERE p.status = 'IN_STOCK' AND b.arrival_date < now() - interval '30 days'`
  )
  console.log(`\nEstoque central parado há mais de 30 dias: ${aged[0].n} peças`)
}

bootstrap()
