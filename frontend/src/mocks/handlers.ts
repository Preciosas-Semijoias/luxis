import { http, HttpResponse } from 'msw'

type Value<T extends string | number> = { value: T }
type Entity = { id: string }
type User = Entity & {
  name: Value<string>
  surname: Value<string>
  phone: Value<string>
  email: Value<string>
  passwordHash: string
  role: 'ADMIN' | 'RESELLER' | 'ASSISTANT' | 'UNASSIGNED'
  status: 'ACTIVE' | 'DISABLED' | 'PENDING'
  residence: {
    address: {
      street: Value<string>
      number: Value<string>
      complement?: Value<string>
      neighborhood: Value<string>
      city: Value<string>
      state: Value<string>
      postalCode: Value<string>
    }
  }
}
type Category = Entity & {
  name: Value<string>
  description?: Value<string>
  status: 'ACTIVE' | 'INACTIVE'
}
type Supplier = Entity & { name: Value<string>; phone: Value<string> }
type ProductModel = Entity & {
  name: Value<string>
  categoryId: string
  suggestedPrice: Value<string>
  description?: Value<string>
  photoUrl?: Value<string>
  status: 'USED' | 'ACTIVE' | 'ARCHIVED'
}
type Product = Entity & {
  serialNumber: Value<string>
  modelId: string
  batchId: string
  unitCost: Value<string>
  salePrice: Value<string>
  status:
    | 'IN_STOCK'
    | 'ASSIGNED'
    | 'SOLD'
    | 'QUARANTINE'
    | 'AT_SUPPLIER'
    | 'LOST'
  ownerId?: string
  soldAt?: string
}
type Batch = Entity & { arrivalDate: string; supplierId: string }
type Customer = Entity & { name: Value<string>; phone: Value<string> }
type Sale = Entity & {
  customerId: string
  resellerId: string
  productIds: string[]
  saleDate: string
  totalAmount: Value<string>
  paymentMethod: 'CASH' | 'PIX' | 'DEBIT' | 'CREDIT' | 'EXCHANGE'
  numberInstallments: Value<number>
  installmentsInterval: Value<number>
  installmentsPaid: Value<number>
  status:
    | 'PENDING'
    | 'CONFIRMED'
    | 'CANCELLED'
    | 'INSTALLMENTS_PENDING'
    | 'INSTALLMENTS_PAID'
    | 'INSTALLMENTS_OVERDUE'
}
type Shipment = Entity & {
  resellerId: string
  createdAt: string
  status: 'PENDING' | 'APPROVED' | 'DELIVERED' | 'CANCELLED'
  productIds: string[]
}
type ItemStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'DONE'
type MockItem = { productId: string; status: ItemStatus; reason?: string }
type ReturnRequest = Entity & {
  resellerId: string
  createdAt: string
  status: string
  items: MockItem[]
}
type Transfer = Entity & {
  items: MockItem[]
  fromResellerId: string
  toResellerId: string
  transferDate: string
  status: string
  correctsId?: string
}
type PasswordResetRequest = Entity & {
  email: Value<string>
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED'
  createdAt: string
}
type MockDb = {
  users: User[]
  categories: Category[]
  suppliers: Supplier[]
  productModels: ProductModel[]
  products: Product[]
  batches: Batch[]
  customers: Customer[]
  sales: Sale[]
  shipments: Shipment[]
  returns: ReturnRequest[]
  transfers: Transfer[]
  passwordResetRequests: PasswordResetRequest[]
}

type MockResult = {
  body?: any
  status?: number
}

let counter = 1000
let currentUserId = 'user-admin'

function id(prefix: string) {
  counter += 1
  return `${prefix}-${counter}`
}

function vo<T extends string | number>(value: T): Value<T> {
  return { value }
}

function money(value: number) {
  return vo(value.toFixed(2))
}

function iso(daysAgo: number) {
  const date = new Date('2026-09-11T12:00:00.000Z')
  date.setDate(date.getDate() - daysAgo)
  return date.toISOString()
}

function createProducts(batchId: string, modelId: string, count: number) {
  return Array.from(
    { length: count },
    (_, index): Product => ({
      id: id('prod'),
      serialNumber: vo(
        `${modelId.toUpperCase()}-${String(index + 1).padStart(3, '0')}`
      ),
      modelId,
      batchId,
      unitCost: money(modelId.includes('anel') ? 52 : 38),
      salePrice: money(modelId.includes('anel') ? 139.9 : 89.9),
      status: 'IN_STOCK'
    })
  )
}

function createSeed(): MockDb {
  counter = 1000
  const admin: User = {
    id: 'user-admin',
    name: vo('Gabriel'),
    surname: vo('Admin'),
    phone: vo('+5511999990000'),
    email: vo('admin@preciosas.local'),
    passwordHash: 'mock',
    role: 'ADMIN',
    status: 'ACTIVE',
    residence: {
      address: {
        street: vo('Rua das Joias'),
        number: vo('100'),
        neighborhood: vo('Centro'),
        city: vo('Sao Paulo'),
        state: vo('SP'),
        postalCode: vo('01001000')
      }
    }
  }
  const resellerA: User = {
    ...admin,
    id: 'user-reseller-a',
    name: vo('Marina'),
    surname: vo('Costa'),
    email: vo('marina@preciosas.local'),
    phone: vo('+5511988881111'),
    role: 'RESELLER'
  }
  const resellerB: User = {
    ...admin,
    id: 'user-reseller-b',
    name: vo('Renata'),
    surname: vo('Lima'),
    email: vo('renata@preciosas.local'),
    phone: vo('+5511977772222'),
    role: 'RESELLER'
  }
  const pendingUser: User = {
    ...admin,
    id: 'user-pending',
    name: vo('Clara'),
    surname: vo('Pendente'),
    email: vo('clara@preciosas.local'),
    phone: vo('+5511966663333'),
    role: 'UNASSIGNED',
    status: 'PENDING'
  }

  const categories: Category[] = [
    {
      id: 'cat-aneis',
      name: vo('Aneis'),
      description: vo('Aneis folheados e semijoias finas'),
      status: 'ACTIVE'
    },
    {
      id: 'cat-colares',
      name: vo('Colares'),
      description: vo('Colares, gargantilhas e escapularios'),
      status: 'ACTIVE'
    },
    {
      id: 'cat-brincos',
      name: vo('Brincos'),
      description: vo('Brincos para uso diario e festas'),
      status: 'ACTIVE'
    }
  ]
  const suppliers: Supplier[] = [
    {
      id: 'sup-aurora',
      name: vo('Aurora Semijoias'),
      phone: vo('+551132323232')
    },
    { id: 'sup-bela', name: vo('Bela Prata'), phone: vo('+551133334444') }
  ]
  const productModels: ProductModel[] = [
    {
      id: 'model-anel-sol',
      name: vo('Anel Solitario Zircônia'),
      categoryId: 'cat-aneis',
      suggestedPrice: money(139.9),
      description: vo('Banho ouro 18k com pedra central'),
      photoUrl: vo(
        'https://images.unsplash.com/photo-1605100804763-247f67b3557e'
      ),
      status: 'ACTIVE'
    },
    {
      id: 'model-colar-luz',
      name: vo('Colar Ponto de Luz'),
      categoryId: 'cat-colares',
      suggestedPrice: money(89.9),
      description: vo('Colar delicado com zircônia'),
      photoUrl: vo(
        'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f'
      ),
      status: 'ACTIVE'
    },
    {
      id: 'model-brinco-argola',
      name: vo('Brinco Argola Lisa'),
      categoryId: 'cat-brincos',
      suggestedPrice: money(79.9),
      description: vo('Argola media para revenda'),
      status: 'USED'
    }
  ]
  const batches: Batch[] = [
    { id: 'batch-001', supplierId: 'sup-aurora', arrivalDate: iso(42) },
    { id: 'batch-002', supplierId: 'sup-bela', arrivalDate: iso(12) }
  ]
  const products = [
    ...createProducts('batch-001', 'model-anel-sol', 8),
    ...createProducts('batch-001', 'model-colar-luz', 7),
    ...createProducts('batch-002', 'model-brinco-argola', 6)
  ]
  products[0].status = 'ASSIGNED'
  products[0].ownerId = resellerA.id
  products[1].status = 'SOLD'
  products[1].ownerId = resellerA.id
  products[1].soldAt = iso(3)
  products[9].status = 'ASSIGNED'
  products[9].ownerId = resellerB.id
  products[10].status = 'SOLD'
  products[10].ownerId = resellerB.id
  products[10].soldAt = iso(6)

  const customers: Customer[] = [
    { id: 'cust-ana', name: vo('Ana Beatriz'), phone: vo('+5511911112222') },
    {
      id: 'cust-julia',
      name: vo('Julia Andrade'),
      phone: vo('+5511933334444')
    },
    {
      id: 'cust-paula',
      name: vo('Paula Nogueira'),
      phone: vo('+5511955556666')
    }
  ]
  const sales: Sale[] = [
    {
      id: 'sale-001',
      customerId: 'cust-ana',
      resellerId: resellerA.id,
      productIds: [products[1].id],
      saleDate: iso(3),
      totalAmount: money(139.9),
      paymentMethod: 'PIX',
      numberInstallments: vo(1),
      installmentsInterval: vo(0),
      installmentsPaid: vo(1),
      status: 'CONFIRMED'
    },
    {
      id: 'sale-002',
      customerId: 'cust-julia',
      resellerId: resellerB.id,
      productIds: [products[10].id],
      saleDate: iso(6),
      totalAmount: money(89.9),
      paymentMethod: 'CREDIT',
      numberInstallments: vo(3),
      installmentsInterval: vo(30),
      installmentsPaid: vo(1),
      status: 'INSTALLMENTS_PENDING'
    }
  ]

  return {
    users: [admin, resellerA, resellerB, pendingUser],
    categories,
    suppliers,
    productModels,
    products,
    batches,
    customers,
    sales,
    shipments: [
      {
        id: 'ship-001',
        resellerId: resellerA.id,
        createdAt: iso(10),
        status: 'DELIVERED',
        productIds: [products[0].id]
      },
      {
        id: 'ship-002',
        resellerId: resellerB.id,
        createdAt: iso(4),
        status: 'PENDING',
        productIds: [products[9].id]
      }
    ],
    returns: [
      {
        id: 'ret-001',
        resellerId: resellerB.id,
        createdAt: iso(2),
        status: 'PENDING',
        items: [{ productId: products[9].id, status: 'PENDING' }]
      }
    ],
    transfers: [
      {
        id: 'trans-001',
        items: [{ productId: products[0].id, status: 'PENDING' }],
        fromResellerId: resellerA.id,
        toResellerId: resellerB.id,
        transferDate: iso(1),
        status: 'PENDING'
      }
    ],
    passwordResetRequests: [
      {
        id: 'reset-001',
        email: vo('marina@preciosas.local'),
        status: 'PENDING',
        createdAt: iso(1)
      }
    ]
  }
}

const database = createSeed()

function result(body?: unknown, status = 200): MockResult {
  return { body, status }
}

function noContent(): MockResult {
  return { status: 204 }
}

function notFound(message = 'Registro mock não encontrado'): MockResult {
  return result({ message }, 404)
}

async function readBody(request: Request) {
  const text = await request.text()
  return text ? JSON.parse(text) : {}
}

function fullName(user?: User) {
  return user ? `${user.name.value} ${user.surname.value}` : 'N/A'
}

function model(product: Product) {
  return database.productModels.find((item) => item.id === product.modelId)
}

function batch(batchId: string) {
  return database.batches.find((item) => item.id === batchId)
}

function productsById(productIds: string[]) {
  return productIds
    .map((productId) =>
      database.products.find((product) => product.id === productId)
    )
    .filter(Boolean) as Product[]
}

function saleProduct(product: Product) {
  return {
    id: product.id,
    serialNumber: product.serialNumber,
    modelId: product.modelId,
    modelName: model(product)?.name ?? vo('Modelo removido'),
    salePrice: product.salePrice,
    unitCost: product.unitCost,
    status: product.status
  }
}

function batchDto(item: Batch) {
  const items = database.products
    .filter((product) => product.batchId === item.id)
    .map((product) => ({
      ...saleProduct(product),
      batchId: item.id,
      quantity: 1
    }))
  const supplier = database.suppliers.find(
    (entry) => entry.id === item.supplierId
  )
  return {
    ...item,
    supplierName: supplier?.name.value ?? 'Fornecedor removido',
    totalItems: items.length,
    totalCost: money(
      items.reduce((sum, product) => sum + Number(product.unitCost.value), 0)
    ),
    items
  }
}

// Vendas e peças à venda: a API real devolve valores simples, não value
// objects (ver backend get-sale.dto.ts). Manter igual para o mock não esconder
// diferença de formato.
function plainSaleProduct(product: Product) {
  const productModel = model(product)
  return {
    id: product.id,
    serialNumber: product.serialNumber.value,
    modelId: product.modelId,
    categoryId: productModel?.categoryId ?? '',
    modelName: productModel?.name.value ?? 'Modelo removido',
    categoryName:
      database.categories.find((c) => c.id === productModel?.categoryId)?.name
        .value ?? '',
    salePrice: product.salePrice.value
  }
}

function saleDto(sale: Sale) {
  const customer = database.customers.find(
    (item) => item.id === sale.customerId
  )
  const reseller = database.users.find((item) => item.id === sale.resellerId)
  return {
    id: sale.id,
    customerId: sale.customerId,
    customerName: customer?.name.value ?? 'Cliente removida',
    customerPhone: customer?.phone.value ?? '',
    resellerId: sale.resellerId,
    resellerName: fullName(reseller),
    products: productsById(sale.productIds).map(plainSaleProduct),
    saleDate: sale.saleDate,
    totalAmount: sale.totalAmount.value,
    paymentMethod: sale.paymentMethod,
    numberInstallments: sale.numberInstallments.value,
    status: sale.status,
    installmentsInterval: sale.installmentsInterval.value,
    installmentsPaid: sale.installmentsPaid.value
  }
}

function kpiSaleDto(sale: Sale) {
  const customer = database.customers.find(
    (item) => item.id === sale.customerId
  )
  const reseller = database.users.find((item) => item.id === sale.resellerId)

  return {
    id: sale.id,
    customerId: sale.customerId,
    customerName: customer?.name.value ?? 'Cliente removida',
    customerPhone: customer?.phone.value ?? '',
    resellerId: sale.resellerId,
    resellerName: fullName(reseller),
    resellerPhone: reseller?.phone.value ?? '',
    products: productsById(sale.productIds).map((product) => ({
      productId: product.id,
      productModelId: product.modelId,
      productModelName: model(product)?.name.value ?? 'Modelo removido',
      salePrice: Number(product.salePrice.value)
    })),
    saleDate: sale.saleDate,
    totalAmount: sale.totalAmount.value,
    paymentMethod: sale.paymentMethod,
    numberInstallments: sale.numberInstallments.value,
    installmentsInterval: sale.installmentsInterval.value,
    installmentsPaid: sale.installmentsPaid.value,
    status: sale.status
  }
}

function shipmentDto(shipment: Shipment) {
  const reseller = database.users.find(
    (user) => user.id === shipment.resellerId
  )
  return {
    id: shipment.id,
    resellerId: shipment.resellerId,
    resellerName: fullName(reseller),
    createdAt: shipment.createdAt,
    status: shipment.status,
    products: productsById(shipment.productIds).map((product) => ({
      id: product.id,
      serialNumber: product.serialNumber.value,
      modelId: product.modelId,
      modelName: model(product)?.name.value ?? 'Modelo removido',
      salePrice: product.salePrice.value,
      status: product.status
    }))
  }
}

function liveItems(items: MockItem[]) {
  return items.filter(
    (i) => i.status !== 'REJECTED' && i.status !== 'CANCELLED'
  )
}

function deriveStatus(items: MockItem[], done: string): string {
  if (items.length === 0 || items.some((i) => i.status === 'PENDING'))
    return 'PENDING'
  if (items.some((i) => i.status === 'DONE')) return done
  if (items.every((i) => i.status === 'CANCELLED')) return 'CANCELLED'
  const accepted = items.filter((i) => i.status === 'ACCEPTED')
  if (accepted.length === 0) return 'REJECTED'
  return accepted.length === items.length ? 'APPROVED' : 'PARTIALLY_ACCEPTED'
}

function pieceDto(item: MockItem) {
  const product = database.products.find((p) => p.id === item.productId)
  return {
    id: item.productId,
    productId: item.productId,
    serialNumber: product?.serialNumber.value ?? 'N/A',
    modelId: product?.modelId,
    productModelId: product?.modelId,
    modelName: product ? (model(product)?.name.value ?? null) : null,
    productModelName: product ? (model(product)?.name.value ?? null) : null,
    salePrice: product?.salePrice.value ?? null,
    status: item.status,
    reason: item.reason ?? null
  }
}

function returnDto(item: ReturnRequest) {
  const reseller = database.users.find((user) => user.id === item.resellerId)
  return {
    id: item.id,
    resellerId: item.resellerId,
    resellerName: fullName(reseller),
    createdAt: item.createdAt,
    status: item.status,
    products: item.items.map(pieceDto)
  }
}

function returnsValue(items: ReturnRequest[]) {
  const cents = items
    .flatMap((item) =>
      productsById(liveItems(item.items).map((i) => i.productId))
    )
    .reduce(
      (acc, product) => acc + Math.round(Number(product.salePrice.value) * 100),
      0
    )
  return (cents / 100).toFixed(2)
}

function transferDto(item: Transfer) {
  const from = database.users.find((user) => user.id === item.fromResellerId)
  const to = database.users.find((user) => user.id === item.toResellerId)
  return {
    id: item.id,
    products: item.items.map(pieceDto),
    fromResellerId: item.fromResellerId,
    fromResellerName: fullName(from),
    toResellerId: item.toResellerId,
    toResellerName: fullName(to),
    transferDate: item.transferDate,
    status: item.status,
    correctsId: item.correctsId ?? null,
    correctedById:
      database.transfers.find((t) => t.correctsId === item.id)?.id ?? null
  }
}

function applyDecisions(
  record: { items: MockItem[]; status: string },
  decisions: { productId: string; status: ItemStatus; reason?: string }[],
  done: string
) {
  for (const d of decisions) {
    const it = record.items.find((i) => i.productId === d.productId)
    if (it) {
      it.status = d.status
      it.reason = d.reason
    }
  }
  record.status = deriveStatus(record.items, done)
}

function applyStatus(
  record: { items: MockItem[]; status: string },
  status: string,
  done: string
) {
  if (status === 'APPROVED') {
    for (const i of record.items)
      if (i.status === 'PENDING') i.status = 'ACCEPTED'
  } else if (status === 'REJECTED' || status === 'CANCELLED') {
    const next: ItemStatus = status === 'REJECTED' ? 'REJECTED' : 'CANCELLED'
    for (const i of record.items)
      if (i.status === 'PENDING' || i.status === 'ACCEPTED') i.status = next
  } else if (status === done) {
    for (const i of record.items) if (i.status === 'ACCEPTED') i.status = 'DONE'
  }
  record.status = deriveStatus(record.items, done)
}

function inventoryFor(userId: string) {
  const products = database.products.filter(
    (product) => product.ownerId === userId && product.status === 'ASSIGNED'
  )
  return database.productModels
    .map((item) => {
      const modelProducts = products.filter(
        (product) => product.modelId === item.id
      )
      return {
        modelId: item.id,
        modelName: item.name.value,
        quantity: modelProducts.length,
        products: modelProducts.map((product) => ({
          id: product.id,
          serialNumber: product.serialNumber.value,
          modelId: item.id,
          modelName: item.name.value,
          salePrice: product.salePrice.value,
          dateAcquired: batch(product.batchId)?.arrivalDate ?? iso(0)
        }))
      }
    })
    .filter((item) => item.quantity > 0)
}

function availableProducts() {
  const available = database.products.filter(
    (product) => product.status === 'IN_STOCK'
  )
  return {
    data: database.categories
      .map((category) => ({
        categoryId: category.id,
        categoryName: category.name.value,
        models: database.productModels
          .filter((item) => item.categoryId === category.id)
          .map((item) => ({
            id: item.id,
            modelName: item.name.value,
            imageUrl: item.photoUrl?.value,
            products: available
              .filter((product) => product.modelId === item.id)
              .map(plainSaleProduct)
          }))
          .filter((item) => item.products.length > 0)
      }))
      .filter((category) => category.models.length > 0)
  }
}

function updateProductOwnership(
  productIds: string[],
  status: Product['status'],
  ownerId?: string
) {
  for (const productId of productIds) {
    const product = database.products.find((item) => item.id === productId)
    if (product) {
      product.status = status
      product.ownerId = ownerId
      product.soldAt =
        status === 'SOLD' ? new Date().toISOString() : product.soldAt
    }
  }
}

function totalSalesValue(sales = database.sales) {
  return sales.reduce((sum, sale) => sum + Number(sale.totalAmount.value), 0)
}

function adminKpi(pathname: string): MockResult | undefined {
  const assignedProducts = database.products.filter(
    (product) => product.status === 'ASSIGNED'
  )
  const inStockProducts = database.products.filter(
    (product) => product.status === 'IN_STOCK'
  )

  if (pathname === '/kpi/admin/products/in-stock/total')
    return result(inStockProducts.length)
  if (
    pathname === '/kpi/admin/products/in-stock' ||
    pathname.includes('/kpi/admin/products/in-stock/for-more-than/')
  ) {
    if (pathname.endsWith('/total')) return result(inStockProducts.length)
    return result(
      inStockProducts.map((product) => ({
        id: product.id,
        serialNumber: product.serialNumber.value,
        modelId: product.modelId,
        modelName: model(product)?.name.value ?? 'Modelo removido',
        status: product.status,
        salePrice: product.salePrice.value,
        dateAcquired: batch(product.batchId)?.arrivalDate ?? iso(0)
      }))
    )
  }
  if (pathname === '/kpi/admin/products/with-resellers/total')
    return result(assignedProducts.length)
  if (pathname === '/kpi/admin/products/with-resellers') {
    return result(
      assignedProducts.map((product) => ({
        id: product.id,
        serialNumber: product.serialNumber.value,
        modelId: product.modelId,
        modelName: model(product)?.name.value ?? 'Modelo removido',
        resellerId: product.ownerId,
        resellerName: fullName(
          database.users.find((user) => user.id === product.ownerId)
        ),
        status: product.status,
        salePrice: product.salePrice.value
      }))
    )
  }
  if (pathname === '/kpi/admin/sales/total') {
    return result({
      totalSales: database.sales.length,
      totalAmount: money(totalSalesValue())
    })
  }
  if (pathname === '/kpi/admin/sales') {
    return result({
      sales: database.sales.map(kpiSaleDto),
      total: database.sales.length
    })
  }
  if (pathname === '/kpi/admin/sales/aggregated-by-day') {
    return result({
      data: database.sales.map((sale) => ({
        date: sale.saleDate.slice(0, 10),
        total: Number(sale.totalAmount.value),
        count: 1
      }))
    })
  }
  if (pathname === '/kpi/admin/sales/resellers/total') {
    return result({
      totalSales: database.sales.length,
      totalAmount: money(totalSalesValue())
    })
  }
  if (pathname === '/kpi/admin/sales/resellers') {
    return result(
      database.users
        .filter((user) => user.role === 'RESELLER')
        .map((user) => {
          const sales = database.sales.filter(
            (sale) => sale.resellerId === user.id
          )
          return {
            resellerId: user.id,
            resellerName: fullName(user),
            totalSales: sales.length,
            totalAmount: money(totalSalesValue(sales))
          }
        })
    )
  }
  if (pathname.includes('/kpi/admin/sales/resellers/')) {
    const parts = pathname.split('/')
    const resellerId = parts.at(-1) === 'total' ? parts.at(-2) : parts.at(-1)
    const sales = database.sales.filter(
      (sale) => sale.resellerId === resellerId
    )
    return pathname.endsWith('/total')
      ? result({
          totalSales: sales.length,
          totalAmount: money(totalSalesValue(sales))
        })
      : result(sales.map(kpiSaleDto))
  }
  if (pathname.includes('/kpi/admin/sales/billing/')) {
    return result({
      totalBilling: money(totalSalesValue()),
      totalAmount: money(totalSalesValue())
    })
  }
  if (pathname.includes('/kpi/admin/ownership-transfers/')) {
    return pathname.endsWith('/total')
      ? result(database.transfers.length)
      : result(database.transfers.map(transferDto))
  }
  if (pathname.includes('/kpi/admin/returns/')) {
    return pathname.endsWith('/total')
      ? result({
          totalReturns: database.returns.length,
          totalValue: returnsValue(database.returns)
        })
      : result({
          returns: database.returns.map(returnDto),
          total: database.returns.length
        })
  }

  return undefined
}

function mySpaceKpi(pathname: string, userId: string): MockResult | undefined {
  const sales = database.sales.filter((sale) => sale.resellerId === userId)

  if (pathname === '/kpi/my-space/sales/monthly') {
    return result(
      sales.map((sale) => ({
        year: new Date(sale.saleDate).getFullYear(),
        month: new Date(sale.saleDate).getMonth() + 1,
        total: Number(sale.totalAmount.value),
        count: 1
      }))
    )
  }
  if (pathname === '/kpi/my-space/sales/average-ticket') {
    return result(sales.length ? totalSalesValue(sales) / sales.length : 0)
  }
  if (pathname === '/kpi/my-space/inventory/current')
    return result(inventoryFor(userId))
  if (pathname === '/kpi/my-space/products/top-selling') {
    return result(
      database.productModels.map((item) => ({
        modelId: item.id,
        modelName: item.name.value,
        quantity: sales
          .flatMap((sale) => sale.productIds)
          .filter(
            (productId) =>
              database.products.find((product) => product.id === productId)
                ?.modelId === item.id
          ).length,
        salePrice: item.suggestedPrice.value,
        totalValue: money(Number(item.suggestedPrice.value)).value
      }))
    )
  }
  if (pathname === '/kpi/my-space/products/longest-time-in-inventory') {
    return result(inventoryFor(userId).flatMap((item) => item.products))
  }
  if (pathname === '/kpi/my-space/returns/value') {
    return result({
      totalValue: returnsValue(
        database.returns.filter((item) => item.resellerId === userId)
      )
    })
  }
  if (pathname === '/kpi/my-space/returns/count') {
    return result(
      database.returns.filter((item) => item.resellerId === userId).length
    )
  }

  return undefined
}

function currentUser() {
  return (
    database.users.find((user) => user.id === currentUserId) ??
    database.users[0]
  )
}

function pageOf(listing: MockResult, request: Request): MockResult {
  const list: any[] = Array.isArray(listing.body) ? listing.body : []
  const q = new URL(request.url).searchParams
  const limit = Math.min(Number(q.get('limit') ?? 20) || 20, 200)
  const page = Math.max(Number(q.get('page') ?? 1) || 1, 1)
  const search = (q.get('search') ?? '').toLowerCase()
  const statuses = q.getAll('status').flatMap((v) => v.split(','))
  const searched = search
    ? list.filter((row) => JSON.stringify(row).toLowerCase().includes(search))
    : list
  const statusCounts: Record<string, number> = {}
  for (const row of searched)
    if (row.status)
      statusCounts[row.status] = (statusCounts[row.status] ?? 0) + 1
  const filtered = statuses.length
    ? searched.filter((row) => statuses.includes(row.status))
    : searched
  const [field, dir] = (q.get('sort') ?? '').split(':')
  const sorted = field
    ? [...filtered].sort(
        (a, b) =>
          String(a[field] ?? '').localeCompare(String(b[field] ?? '')) *
          (dir === 'desc' ? -1 : 1)
      )
    : filtered
  return result({
    items: sorted.slice((page - 1) * limit, page * limit),
    total: sorted.length,
    page,
    limit,
    statusCounts,
    totals: {
      unitCost: sumField(sorted, 'unitCost'),
      salePrice: sumField(sorted, 'salePrice'),
      totalAmount: sumField(sorted, 'totalAmount')
    }
  })
}

function sumField(rows: any[], key: string) {
  const read = (v: any) => Number(v?.value ?? v) || 0
  return rows.reduce((acc, row) => acc + read(row[key]), 0).toFixed(2)
}

// ---- Qualidade (ocorrências, remessas ao fornecedor, visão por fornecedor) ----
type MockOccurrence = {
  id: string
  productId: string
  reason: string
  reasonNote: string | null
  origin: string
  status: 'OPEN' | 'CLOSED' | 'CANCELLED'
  outcome: string | null
  rebathCost: number
  refundAmount: number | null
  openedAt: string
  closedAt: string | null
}
type MockDispatchItem = {
  id: string
  occurrenceId: string
  sentAt: string | null
  returnedAt: string | null
}
type MockDispatch = {
  id: string
  supplierId: string
  status: 'OPEN' | 'SENT' | 'CLOSED' | 'CANCELLED'
  notes: string | null
  createdAt: string
  sentAt: string | null
  closedAt: string | null
  items: MockDispatchItem[]
}

const qualityDb: { occurrences: MockOccurrence[]; dispatches: MockDispatch[] } =
  { occurrences: [], dispatches: [] }

const OVERDUE_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

function supplierOfProduct(product: Product) {
  const supplierId = batch(product.batchId)?.supplierId
  return database.suppliers.find((entry) => entry.id === supplierId)
}

function firstSentAt(occurrenceId: string) {
  const sent = qualityDb.dispatches
    .flatMap((dispatch) => dispatch.items)
    .filter((item) => item.occurrenceId === occurrenceId && item.sentAt)
    .map((item) => item.sentAt as string)
    .sort()
  return sent[0] ?? null
}

function occurrenceCost(occurrence: MockOccurrence, unitCost: number) {
  if (occurrence.status !== 'CLOSED') return 0
  switch (occurrence.outcome) {
    case 'REBATHED':
      return occurrence.rebathCost
    case 'REFUNDED':
      return unitCost - (occurrence.refundAmount ?? 0)
    case 'UNRESOLVED_LOSS':
      return unitCost
    default:
      return 0
  }
}

function occurrenceDto(occurrence: MockOccurrence) {
  const product = database.products.find(
    (item) => item.id === occurrence.productId
  ) as Product
  const unitCost = Number(product.unitCost.value)
  const supplier = supplierOfProduct(product)
  const sentAt = firstSentAt(occurrence.id)
  const end = occurrence.closedAt ? Date.parse(occurrence.closedAt) : Date.now()
  return {
    id: occurrence.id,
    productId: product.id,
    serialNumber: product.serialNumber.value,
    modelName: model(product)?.name.value ?? '',
    supplierId: supplier?.id ?? '',
    supplierName: supplier?.name.value ?? '',
    reason: occurrence.reason,
    reasonNote: occurrence.reasonNote,
    origin: occurrence.origin,
    status: occurrence.status,
    outcome: occurrence.outcome,
    rebathCost: occurrence.rebathCost,
    refundAmount: occurrence.refundAmount,
    unitCost,
    supplierCost: occurrenceCost(occurrence, unitCost),
    openedAt: occurrence.openedAt,
    closedAt: occurrence.closedAt,
    daysAtSupplier: sentAt
      ? Math.floor((end - Date.parse(sentAt)) / DAY_MS)
      : null
  }
}

function dispatchDto(dispatch: MockDispatch) {
  const supplier = database.suppliers.find(
    (entry) => entry.id === dispatch.supplierId
  )
  const returned = dispatch.items.filter((item) => item.returnedAt).length
  return {
    id: dispatch.id,
    supplierId: dispatch.supplierId,
    supplierName: supplier?.name.value ?? '',
    status: dispatch.status,
    notes: dispatch.notes,
    createdAt: dispatch.createdAt,
    sentAt: dispatch.sentAt,
    closedAt: dispatch.closedAt,
    itemCount: dispatch.items.length,
    returnedCount: returned,
    pendingCount: dispatch.items.length - returned
  }
}

function dispatchDetail(dispatch: MockDispatch) {
  return {
    ...dispatchDto(dispatch),
    items: dispatch.items.map((item) => ({
      id: item.id,
      sentAt: item.sentAt,
      returnedAt: item.returnedAt,
      occurrence: occurrenceDto(
        qualityDb.occurrences.find(
          (entry) => entry.id === item.occurrenceId
        ) as MockOccurrence
      )
    }))
  }
}

function setProductStatus(productId: string, status: Product['status']) {
  const product = database.products.find((item) => item.id === productId)
  if (product) product.status = status
}

function conflict(message: string) {
  return result({ message }, 409)
}

/** Espelha as rotas `/quality/*` (só ADMIN e ASSISTANT; revendedora recebe 403). */
function qualityRoute(
  pathname: string,
  method: string,
  body: Record<string, any>,
  user: User,
  query: URLSearchParams
): MockResult | undefined {
  if (!pathname.startsWith('/quality')) return undefined
  if (user.role !== 'ADMIN' && user.role !== 'ASSISTANT') {
    return result({ message: 'Forbidden' }, 403)
  }
  const parts = pathname.split('/').filter(Boolean) // quality, <recurso>, <id>, <ação>
  const [, resource, resourceId, action, subId] = parts
  const occurrence = (occId?: string) =>
    qualityDb.occurrences.find((entry) => entry.id === occId)
  const dispatch = (dispId?: string) =>
    qualityDb.dispatches.find((entry) => entry.id === dispId)

  if (resource === 'occurrences') {
    if (!resourceId && method === 'GET') {
      const status = query.get('status')
      const supplierId = query.get('supplierId')
      return result(
        qualityDb.occurrences
          .map(occurrenceDto)
          .filter((item) => !status || item.status === status)
          .filter((item) => !supplierId || item.supplierId === supplierId)
      )
    }
    if (!resourceId && method === 'POST') {
      const product = database.products.find(
        (item) => item.id === body.productId
      )
      if (!product) return notFound('Peça não encontrada')
      if (product.status !== 'IN_STOCK') {
        return conflict('Só peças em estoque podem ser reservadas')
      }
      const created: MockOccurrence = {
        id: id('occ'),
        productId: product.id,
        reason: body.reason,
        reasonNote: body.reasonNote ?? null,
        origin: body.origin,
        status: 'OPEN',
        outcome: null,
        rebathCost: 0,
        refundAmount: null,
        openedAt: new Date().toISOString(),
        closedAt: null
      }
      qualityDb.occurrences.unshift(created)
      product.status = 'QUARANTINE'
      return result(occurrenceDto(created), 201)
    }
    const found = occurrence(resourceId)
    if (!found) return notFound('Ocorrência não encontrada')
    if (found.status !== 'OPEN') return conflict('A ocorrência não está aberta')
    if (action === 'cancel') {
      found.status = 'CANCELLED'
      found.closedAt = new Date().toISOString()
      setProductStatus(found.productId, 'IN_STOCK')
      return result(occurrenceDto(found), 201)
    }
    if (action === 'discard') {
      found.status = 'CLOSED'
      found.outcome = 'UNRESOLVED_LOSS'
      found.closedAt = new Date().toISOString()
      setProductStatus(found.productId, 'LOST')
      return result(occurrenceDto(found), 201)
    }
  }

  if (resource === 'dispatches') {
    if (!resourceId && method === 'GET') {
      const status = query.get('status')
      const supplierId = query.get('supplierId')
      return result(
        qualityDb.dispatches
          .filter((item) => !status || item.status === status)
          .filter((item) => !supplierId || item.supplierId === supplierId)
          .map(dispatchDto)
      )
    }
    if (!resourceId && method === 'POST') {
      const created: MockDispatch = {
        id: id('disp'),
        supplierId: body.supplierId,
        status: 'OPEN',
        notes: body.notes ?? null,
        createdAt: new Date().toISOString(),
        sentAt: null,
        closedAt: null,
        items: []
      }
      qualityDb.dispatches.unshift(created)
      return result(dispatchDto(created), 201)
    }
    const found = dispatch(resourceId)
    if (!found) return notFound('Remessa não encontrada')
    if (!action && method === 'GET') return result(dispatchDetail(found))
    if (action === 'occurrences' && method === 'POST') {
      if (found.status !== 'OPEN')
        return conflict('Só remessas abertas recebem ocorrências')
      for (const occId of body.occurrenceIds ?? []) {
        if (!found.items.some((item) => item.occurrenceId === occId)) {
          found.items.push({
            id: id('item'),
            occurrenceId: occId,
            sentAt: null,
            returnedAt: null
          })
        }
      }
      return result(dispatchDetail(found), 201)
    }
    if (action === 'occurrences' && method === 'DELETE') {
      found.items = found.items.filter((item) => item.occurrenceId !== subId)
      return result(dispatchDetail(found))
    }
    if (action === 'send') {
      if (found.status !== 'OPEN' || found.items.length === 0) {
        return conflict('Só remessas abertas e com peças podem ser enviadas')
      }
      const now = new Date().toISOString()
      found.status = 'SENT'
      found.sentAt = now
      for (const item of found.items) {
        item.sentAt = now
        const occ = occurrence(item.occurrenceId)
        if (occ) setProductStatus(occ.productId, 'AT_SUPPLIER')
      }
      return result(dispatchDetail(found), 201)
    }
    if (action === 'close') {
      if (found.status !== 'SENT')
        return conflict('Só remessas enviadas podem ser encerradas')
      found.status = 'CLOSED'
      found.closedAt = new Date().toISOString()
      return result(dispatchDetail(found), 201)
    }
    if (action === 'cancel') {
      if (found.status !== 'OPEN')
        return conflict('Só remessas abertas podem ser canceladas')
      found.status = 'CANCELLED'
      found.items = []
      return result(dispatchDetail(found), 201)
    }
  }

  if (resource === 'dispatch-items' && action === 'resolve') {
    const owner = qualityDb.dispatches.find((entry) =>
      entry.items.some((item) => item.id === resourceId)
    )
    const item = owner?.items.find((entry) => entry.id === resourceId)
    const occ = occurrence(item?.occurrenceId)
    if (!owner || !item || !occ)
      return notFound('Item da remessa não encontrado')
    const product = database.products.find(
      (entry) => entry.id === occ.productId
    ) as Product
    const unitCost = Number(product.unitCost.value)
    if (body.outcome === 'REFUNDED') {
      if (body.refundAmount == null)
        return result({ message: 'Informe o valor reembolsado' }, 422)
      if (Number(body.refundAmount) > unitCost) {
        return result({ message: 'Reembolso maior que o custo da peça' }, 422)
      }
    }
    occ.status = 'CLOSED'
    occ.outcome = body.outcome
    occ.rebathCost = Number(body.rebathCost ?? 0)
    occ.refundAmount =
      body.refundAmount == null ? null : Number(body.refundAmount)
    occ.closedAt = new Date().toISOString()
    item.returnedAt = occ.closedAt
    if (body.outcome === 'REBATHED') setProductStatus(product.id, 'IN_STOCK')
    else setProductStatus(product.id, 'LOST')
    if (body.outcome === 'EXCHANGED') {
      database.products.push({
        ...product,
        id: id('prod'),
        serialNumber: vo(`${product.serialNumber.value}-T`),
        status: 'IN_STOCK'
      })
    }
    return result(dispatchDetail(owner), 201)
  }

  if (resource === 'suppliers' && method === 'GET') {
    const bySupplier = new Map<string, ReturnType<typeof occurrenceDto>[]>()
    for (const occ of qualityDb.occurrences) {
      const dto = occurrenceDto(occ)
      bySupplier.set(dto.supplierId, [
        ...(bySupplier.get(dto.supplierId) ?? []),
        dto
      ])
    }
    // Fornecedor com item conferido entra no resumo mesmo sem ocorrência.
    for (const supplierId of specsSupplierIdsWithConference()) {
      if (!bySupplier.has(supplierId)) bySupplier.set(supplierId, [])
    }
    return result(
      [...bySupplier.entries()].map(([supplierId, list]) => {
        const live = list.filter((item) => item.status !== 'CANCELLED')
        const closed = live.filter(
          (item) => item.status === 'CLOSED' && item.daysAtSupplier != null
        )
        const count = (outcome: string) =>
          live.filter((item) => item.outcome === outcome).length
        return {
          supplierId,
          supplierName:
            list[0]?.supplierName ??
            database.suppliers.find((entry) => entry.id === supplierId)?.name
              .value ??
            '—',
          ...supplierConference(supplierId),
          occurrences: live.length,
          openCount: live.filter((item) => item.status === 'OPEN').length,
          overdueCount: live.filter(
            (item) =>
              item.status === 'OPEN' &&
              (item.daysAtSupplier ?? 0) > OVERDUE_DAYS
          ).length,
          rebathedCount: count('REBATHED'),
          exchangedCount: count('EXCHANGED'),
          refundedCount: count('REFUNDED'),
          lostCount: count('UNRESOLVED_LOSS'),
          averageDaysToResolve: closed.length
            ? closed.reduce(
                (sum, item) => sum + (item.daysAtSupplier ?? 0),
                0
              ) / closed.length
            : null,
          totalCost: live.reduce((sum, item) => sum + item.supplierCost, 0)
        }
      })
    )
  }
  return notFound()
}

// ---- Especificações (combinado, conferência da chegada, comparação) ----
type MockModelSpec = {
  id: string
  modelId: string
  supplierId: string
  agreedWeightG: number | null
  agreedPlatingMilesimos: number | null
  agreedBaseMetal: string | null
  weightTolerancePct: number
}
type MockItemSpec = {
  batchId: string
  modelId: string
  agreedWeightG: number | null
  agreedPlatingMilesimos: number | null
  agreedBaseMetal: string | null
  tolerancePct: number
  measuredAvgWeightG: number | null
  declaredPlatingMilesimos: number | null
  declaredBaseMetal: string | null
  reportRef: string | null
  conferredAt: string | null
}

const specsDb: {
  modelSpecs: MockModelSpec[]
  itemSpecs: MockItemSpec[]
  measured: Map<string, number | null>
} = { modelSpecs: [], itemSpecs: [], measured: new Map() }

/** Dois itens de exemplo: um fora do combinado e um dentro (quando o seed tem lotes para isso). */
function seedSpecs() {
  const pairs: { batchId: string; modelId: string; supplierId: string }[] = []
  for (const product of database.products) {
    const owner = batch(product.batchId)
    if (
      owner &&
      !pairs.some(
        (pair) =>
          pair.batchId === product.batchId && pair.modelId === product.modelId
      )
    ) {
      pairs.push({
        batchId: product.batchId,
        modelId: product.modelId,
        supplierId: owner.supplierId
      })
    }
  }
  pairs.slice(0, 2).forEach((pair, index) => {
    specsDb.modelSpecs.push({
      id: id('spec'),
      modelId: pair.modelId,
      supplierId: pair.supplierId,
      agreedWeightG: 2.5,
      agreedPlatingMilesimos: 3,
      agreedBaseMetal: 'BRASS',
      weightTolerancePct: 5
    })
    specsDb.itemSpecs.push({
      batchId: pair.batchId,
      modelId: pair.modelId,
      agreedWeightG: 2.5,
      agreedPlatingMilesimos: 3,
      agreedBaseMetal: 'BRASS',
      tolerancePct: 5,
      measuredAvgWeightG: index === 0 ? 2.2 : 2.5,
      declaredPlatingMilesimos: 3,
      declaredBaseMetal: index === 0 ? null : 'BRASS',
      reportRef: index === 0 ? 'Laudo 07/2026' : null,
      conferredAt: new Date().toISOString()
    })
  })
}
seedSpecs()

function itemPieces(batchId: string, modelId: string) {
  // Peças nascidas de troca (serial terminado em -T no mock) ficam fora da conferência.
  return database.products.filter(
    (product) =>
      product.batchId === batchId &&
      product.modelId === modelId &&
      !product.serialNumber.value.endsWith('-T')
  )
}

type Criterion = 'OK' | 'OUT' | 'NO_DATA'

/** Mesma regra do backend: peso abaixo da tolerância, milésimos menores e metal diferente reprovam; sem dado não aprova. */
function evaluateItem(item: MockItemSpec, effectiveWeight: number | null) {
  const weight: Criterion =
    effectiveWeight == null || item.agreedWeightG == null
      ? 'NO_DATA'
      : effectiveWeight <
          item.agreedWeightG * (1 - item.tolerancePct / 100) - 0.0005
        ? 'OUT'
        : 'OK'
  const plating: Criterion =
    item.declaredPlatingMilesimos == null || item.agreedPlatingMilesimos == null
      ? 'NO_DATA'
      : item.declaredPlatingMilesimos < item.agreedPlatingMilesimos
        ? 'OUT'
        : 'OK'
  const metal: Criterion =
    item.declaredBaseMetal == null || item.agreedBaseMetal == null
      ? 'NO_DATA'
      : item.declaredBaseMetal !== item.agreedBaseMetal
        ? 'OUT'
        : 'OK'
  const criteria = { weight, plating, metal }
  const values = Object.values(criteria)
  const status =
    !item.conferredAt || values.every((value) => value === 'NO_DATA')
      ? 'NOT_CONFERRED'
      : values.includes('OUT')
        ? 'OUT'
        : 'WITHIN'
  return {
    status,
    criteria,
    weightDeviationPct:
      status !== 'NOT_CONFERRED' &&
      effectiveWeight != null &&
      item.agreedWeightG
        ? Math.round(
            ((effectiveWeight - item.agreedWeightG) / item.agreedWeightG) * 1000
          ) / 10
        : null
  }
}

function effectiveWeightOf(item: MockItemSpec, pieces: Product[]) {
  const weights = pieces
    .map((piece) =>
      specsDb.measured.has(piece.id) && specsDb.measured.get(piece.id) != null
        ? (specsDb.measured.get(piece.id) as number)
        : item.measuredAvgWeightG
    )
    .filter((value): value is number => value != null)
  return weights.length
    ? Math.round(
        (weights.reduce((sum, value) => sum + value, 0) / weights.length) * 1000
      ) / 1000
    : null
}

function batchItemDto(batchId: string, modelId: string) {
  const pieces = itemPieces(batchId, modelId)
  const model = database.productModels.find((entry) => entry.id === modelId)
  const supplierId = batch(batchId)?.supplierId ?? ''
  const stored = specsDb.itemSpecs.find(
    (entry) => entry.batchId === batchId && entry.modelId === modelId
  )
  const current = specsDb.modelSpecs.find(
    (entry) => entry.modelId === modelId && entry.supplierId === supplierId
  )
  const item: MockItemSpec = stored ?? {
    batchId,
    modelId,
    agreedWeightG: current?.agreedWeightG ?? null,
    agreedPlatingMilesimos: current?.agreedPlatingMilesimos ?? null,
    agreedBaseMetal: current?.agreedBaseMetal ?? null,
    tolerancePct: current?.weightTolerancePct ?? 5,
    measuredAvgWeightG: null,
    declaredPlatingMilesimos: null,
    declaredBaseMetal: null,
    reportRef: null,
    conferredAt: null
  }
  const effective = effectiveWeightOf(item, pieces)
  return {
    modelId,
    modelName: model?.name.value ?? '—',
    pieceCount: pieces.length,
    agreedWeightG: item.agreedWeightG,
    agreedPlatingMilesimos: item.agreedPlatingMilesimos,
    agreedBaseMetal: item.agreedBaseMetal,
    tolerancePct: item.tolerancePct,
    measuredAvgWeightG: item.measuredAvgWeightG,
    declaredPlatingMilesimos: item.declaredPlatingMilesimos,
    declaredBaseMetal: item.declaredBaseMetal,
    reportRef: item.reportRef,
    conferredAt: item.conferredAt,
    effectiveAvgWeightG: effective,
    evaluation: evaluateItem(item, effective)
  }
}

/** Conferência de um fornecedor: itens conferidos, fora do combinado e desvio médio ponderado. */
function supplierConference(supplierId: string) {
  let conferred = 0
  let out = 0
  let weightSum = 0
  let absSum = 0
  let weightPieces = 0
  for (const item of specsDb.itemSpecs) {
    if (batch(item.batchId)?.supplierId !== supplierId) continue
    const dto = batchItemDto(item.batchId, item.modelId)
    if (dto.evaluation.status === 'NOT_CONFERRED') continue
    conferred += 1
    if (dto.evaluation.status === 'OUT') out += 1
    if (dto.evaluation.weightDeviationPct != null) {
      weightSum += dto.evaluation.weightDeviationPct * dto.pieceCount
      absSum += Math.abs(dto.evaluation.weightDeviationPct) * dto.pieceCount
      weightPieces += dto.pieceCount
    }
  }
  return {
    itemsConferred: conferred,
    itemsOutOfSpec: out,
    avgWeightDeviationPct: weightPieces
      ? Math.round((weightSum / weightPieces) * 10) / 10
      : null,
    avgAbsWeightDeviationPct: weightPieces
      ? Math.round((absSum / weightPieces) * 10) / 10
      : null
  }
}

function specsSupplierIdsWithConference() {
  return [
    ...new Set(
      specsDb.itemSpecs
        .map((item) => batch(item.batchId)?.supplierId)
        .filter((value): value is string => !!value)
    )
  ].filter((supplierId) => supplierConference(supplierId).itemsConferred > 0)
}

const MOCK_METALS = ['BRASS', 'ZAMAC', 'COPPER', 'STEEL', 'OTHER']

/** Validação de valores como o backend (422 em pt). */
function specValuesError(values: Record<string, any>) {
  const checks: [string, string, number, number][] = [
    ['agreedWeightG', 'Peso combinado', 99999.999, 3],
    ['measuredAvgWeightG', 'Peso médio medido', 99999.999, 3],
    ['agreedPlatingMilesimos', 'Milésimos combinados', 9999.9, 1],
    ['declaredPlatingMilesimos', 'Milésimos declarados', 9999.9, 1],
    ['weightTolerancePct', 'Tolerância de peso', 100, 2]
  ]
  for (const [key, label, max, places] of checks) {
    const value = values[key]
    if (value == null) continue
    if (typeof value !== 'number' || value < 0 || value > max) {
      return `${label} deve estar entre 0 e ${max}.`
    }
    if (
      Math.abs(value * 10 ** places - Math.round(value * 10 ** places)) > 1e-6
    ) {
      return `${label} aceita no máximo ${places} casa(s) decimal(is).`
    }
  }
  for (const key of ['agreedBaseMetal', 'declaredBaseMetal']) {
    if (values[key] != null && !MOCK_METALS.includes(values[key])) {
      return `Metal-base inválido. Use: ${MOCK_METALS.join(', ')}.`
    }
  }
  return null
}

/** Espelha as rotas `/specs/*` (só ADMIN e ASSISTANT; revendedora recebe 403). */
function specsRoute(
  pathname: string,
  method: string,
  body: Record<string, any>,
  user: User
): MockResult | undefined {
  if (!pathname.startsWith('/specs')) return undefined
  if (user.role !== 'ADMIN' && user.role !== 'ASSISTANT') {
    return result({ message: 'Forbidden' }, 403)
  }
  const [, area, areaId, sub, subId, action] = pathname
    .split('/')
    .filter(Boolean)
  const SPEC_FIELDS = [
    'agreedWeightG',
    'agreedPlatingMilesimos',
    'agreedBaseMetal',
    'weightTolerancePct',
    'measuredAvgWeightG',
    'declaredPlatingMilesimos',
    'declaredBaseMetal',
    'reportRef'
  ]

  if (area === 'models' && sub === 'suppliers') {
    const dto = (spec: MockModelSpec) => ({
      ...spec,
      supplierName:
        database.suppliers.find((entry) => entry.id === spec.supplierId)?.name
          .value ?? '—'
    })
    if (!subId && method === 'GET') {
      return result(
        specsDb.modelSpecs.filter((spec) => spec.modelId === areaId).map(dto)
      )
    }
    const found = specsDb.modelSpecs.find(
      (spec) => spec.modelId === areaId && spec.supplierId === subId
    )
    if (method === 'PUT') {
      if (!database.suppliers.some((entry) => entry.id === subId)) {
        return notFound('Fornecedor não encontrado')
      }
      const error = specValuesError(body)
      if (error) return result({ message: error }, 422)
      const target: MockModelSpec = found ?? {
        id: id('spec'),
        modelId: areaId,
        supplierId: subId,
        agreedWeightG: null,
        agreedPlatingMilesimos: null,
        agreedBaseMetal: null,
        weightTolerancePct: 5
      }
      for (const key of [
        'agreedWeightG',
        'agreedPlatingMilesimos',
        'agreedBaseMetal'
      ] as const) {
        if (key in body) (target as any)[key] = body[key]
      }
      if (body.weightTolerancePct != null) {
        target.weightTolerancePct = body.weightTolerancePct
      }
      if (!found) specsDb.modelSpecs.push(target)
      return result(dto(target))
    }
    if (method === 'DELETE') {
      if (!found) return notFound('Combinado não encontrado')
      specsDb.modelSpecs = specsDb.modelSpecs.filter((spec) => spec !== found)
      return noContent()
    }
  }

  if (area === 'models' && sub === 'comparison' && method === 'GET') {
    const supplierIds = new Set<string>([
      ...specsDb.modelSpecs
        .filter((spec) => spec.modelId === areaId)
        .map((spec) => spec.supplierId),
      ...database.batches
        .filter((entry) =>
          database.products.some(
            (product) =>
              product.batchId === entry.id && product.modelId === areaId
          )
        )
        .map((entry) => entry.supplierId)
    ])
    return result(
      [...supplierIds].map((supplierId) => {
        const spec = specsDb.modelSpecs.find(
          (entry) => entry.modelId === areaId && entry.supplierId === supplierId
        )
        const items = database.batches
          .filter((entry) => entry.supplierId === supplierId)
          .map((entry) => batchItemDto(entry.id, areaId))
          .filter(
            (dto) =>
              dto.pieceCount > 0 && dto.evaluation.status !== 'NOT_CONFERRED'
          )
        const pieces = items.reduce((sum, dto) => sum + dto.pieceCount, 0)
        const weighted = (
          read: (dto: (typeof items)[number]) => number | null
        ) => {
          const rows = items.filter((dto) => read(dto) != null)
          const total = rows.reduce((sum, dto) => sum + dto.pieceCount, 0)
          return total
            ? Math.round(
                (rows.reduce(
                  (sum, dto) => sum + (read(dto) as number) * dto.pieceCount,
                  0
                ) /
                  total) *
                  1000
              ) / 1000
            : null
        }
        return {
          supplierId,
          supplierName:
            database.suppliers.find((entry) => entry.id === supplierId)?.name
              .value ?? '—',
          agreedWeightG: spec?.agreedWeightG ?? null,
          agreedPlatingMilesimos: spec?.agreedPlatingMilesimos ?? null,
          agreedBaseMetal: spec?.agreedBaseMetal ?? null,
          avgMeasuredWeightG: pieces
            ? weighted((dto) => dto.effectiveAvgWeightG)
            : null,
          weightDeviationPct: weighted(
            (dto) => dto.evaluation.weightDeviationPct
          ),
          avgAbsWeightDeviationPct: weighted((dto) =>
            dto.evaluation.weightDeviationPct == null
              ? null
              : Math.abs(dto.evaluation.weightDeviationPct)
          ),
          itemsConferred: items.length,
          itemsOutOfSpec: items.filter((dto) => dto.evaluation.status === 'OUT')
            .length,
          outOfSpecOccurrences: qualityDb.occurrences.filter((occ) => {
            const product = database.products.find(
              (entry) => entry.id === occ.productId
            )
            return (
              occ.reason === 'OUT_OF_SPEC' &&
              occ.status !== 'CANCELLED' &&
              product?.modelId === areaId &&
              batch(product.batchId)?.supplierId === supplierId
            )
          }).length
        }
      })
    )
  }

  if (area === 'batches' && sub === 'items') {
    if (!batch(areaId)) return notFound('Lote não encontrado')
    if (!subId && method === 'GET') {
      const modelIds = [
        ...new Set(
          database.products
            .filter((product) => product.batchId === areaId)
            .map((product) => product.modelId)
        )
      ]
      return result(
        modelIds
          .map((modelId) => batchItemDto(areaId, modelId))
          .filter((dto) => dto.pieceCount > 0)
          .sort((a, b) => a.modelName.localeCompare(b.modelName))
      )
    }
    if (subId && !action && method === 'PUT') {
      if (itemPieces(areaId, subId).length === 0) {
        return result({ message: 'Este modelo não tem peças neste lote.' }, 422)
      }
      const error = specValuesError(body)
      if (error) return result({ message: error }, 422)
      const base = batchItemDto(areaId, subId)
      let target = specsDb.itemSpecs.find(
        (entry) => entry.batchId === areaId && entry.modelId === subId
      )
      if (!target) {
        target = {
          batchId: areaId,
          modelId: subId,
          agreedWeightG: base.agreedWeightG,
          agreedPlatingMilesimos: base.agreedPlatingMilesimos,
          agreedBaseMetal: base.agreedBaseMetal,
          tolerancePct: base.tolerancePct,
          measuredAvgWeightG: null,
          declaredPlatingMilesimos: null,
          declaredBaseMetal: null,
          reportRef: null,
          conferredAt: null
        }
        specsDb.itemSpecs.push(target)
      }
      for (const key of SPEC_FIELDS) {
        if (!(key in body)) continue
        if (key === 'weightTolerancePct') {
          if (body[key] != null) target.tolerancePct = body[key]
        } else {
          ;(target as any)[key] = body[key]
        }
      }
      if (
        [
          'measuredAvgWeightG',
          'declaredPlatingMilesimos',
          'declaredBaseMetal',
          'reportRef'
        ].some((key) => body[key] != null)
      ) {
        target.conferredAt = new Date().toISOString()
      }
      return result(batchItemDto(areaId, subId))
    }
    if (subId && action === 'occurrences' && method === 'POST') {
      const dto = batchItemDto(areaId, subId)
      if (dto.evaluation.status !== 'OUT') {
        return conflict('Só item fora do combinado pode abrir ocorrência.')
      }
      const opened: ReturnType<typeof occurrenceDto>[] = []
      const skipped: {
        productId: string
        serialNumber: string
        reason: string
      }[] = []
      for (const piece of itemPieces(areaId, subId)) {
        const skip = (reason: string) =>
          skipped.push({
            productId: piece.id,
            serialNumber: piece.serialNumber.value,
            reason
          })
        if (
          qualityDb.occurrences.some(
            (occ) => occ.productId === piece.id && occ.status === 'OPEN'
          )
        ) {
          skip('ALREADY_OPEN')
        } else if (piece.status !== 'IN_STOCK') {
          skip('NOT_IN_STOCK')
        } else {
          const created: MockOccurrence = {
            id: id('occ'),
            productId: piece.id,
            reason: 'OUT_OF_SPEC',
            reasonNote: body.note ?? null,
            origin: 'ARRIVAL',
            status: 'OPEN',
            outcome: null,
            rebathCost: 0,
            refundAmount: null,
            openedAt: new Date().toISOString(),
            closedAt: null
          }
          qualityDb.occurrences.unshift(created)
          piece.status = 'QUARANTINE'
          opened.push(occurrenceDto(created))
        }
      }
      return result({ opened, skipped }, 201)
    }
  }

  if (area === 'products' && sub === 'measured-weight' && method === 'PUT') {
    const product = database.products.find((entry) => entry.id === areaId)
    if (!product) return notFound('Peça não encontrada')
    const value = body.measuredWeightG ?? null
    const error = specValuesError({ agreedWeightG: value })
    if (error) return result({ message: error }, 422)
    if (value === null) specsDb.measured.delete(areaId)
    else specsDb.measured.set(areaId, value)
    return result({ productId: areaId, measuredWeightG: value })
  }
  return notFound()
}

async function route(pathname: string, request: Request): Promise<MockResult> {
  const method = request.method.toUpperCase()
  const body = ['POST', 'PUT', 'PATCH'].includes(method)
    ? await readBody(request)
    : {}
  const user = currentUser()

  if (method === 'GET' && pathname.endsWith('/page')) {
    return pageOf(
      await route(pathname.replace(/\/page$/, ''), request),
      request
    )
  }

  const qualityResponse = qualityRoute(
    pathname,
    method,
    body,
    user,
    new URL(request.url).searchParams
  )
  if (qualityResponse) return qualityResponse

  const specsResponse = specsRoute(pathname, method, body, user)
  if (specsResponse) return specsResponse

  if (pathname === '/health') return result({ status: 'ok', mode: 'msw' })
  if (pathname === '/auth/verify') return result({ user })
  if (
    pathname === '/auth/change-password' ||
    pathname === '/auth/reset-password'
  )
    return noContent()
  if (pathname === '/auth/forgot-password') {
    database.passwordResetRequests.unshift({
      id: id('reset'),
      email: vo(String(body.email ?? 'mock@preciosas.local')),
      status: 'PENDING',
      createdAt: new Date().toISOString()
    })
    return result({ message: 'Solicitação mock criada' })
  }
  if (pathname === '/auth/password-reset-requests')
    return result(database.passwordResetRequests)
  if (pathname.includes('/auth/password-reset-requests/')) {
    const resetId = pathname.split('/').at(-2)
    const item = database.passwordResetRequests.find(
      (entry) => entry.id === resetId
    )
    if (!item) return notFound()
    if (item.status !== 'PENDING')
      return result({ message: 'Pedido já resolvido' }, 400)
    item.status = pathname.endsWith('/approve') ? 'APPROVED' : 'REJECTED'
    // O mock não envia e-mail: a tela mostra o caminho de copiar o link
    return result({ emailSent: false })
  }

  if (pathname === '/suppliers') {
    if (method === 'GET') return result(database.suppliers)
    const supplier: Supplier = {
      id: id('sup'),
      name: vo(body.name),
      phone: vo(body.phone)
    }
    database.suppliers.push(supplier)
    return result(supplier, 201)
  }
  if (pathname.startsWith('/suppliers/')) {
    const supplier = database.suppliers.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!supplier) return notFound()
    if (method === 'DELETE') {
      database.suppliers = database.suppliers.filter(
        (item) => item.id !== supplier.id
      )
      return noContent()
    }
    supplier.name = vo(body.name ?? supplier.name.value)
    supplier.phone = vo(body.phone ?? supplier.phone.value)
    return result(supplier)
  }

  if (pathname === '/categories') {
    if (method === 'GET') return result(database.categories)
    const category: Category = {
      id: id('cat'),
      name: vo(body.name),
      description: body.description ? vo(body.description) : undefined,
      status: 'ACTIVE'
    }
    database.categories.push(category)
    return result(category, 201)
  }
  if (pathname.endsWith('/code-suggestion')) return result({ code: 'NOVA' })
  if (pathname.startsWith('/categories/')) {
    const category = database.categories.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!category) return notFound()
    category.status = body.status ?? category.status
    category.name = vo(body.name ?? category.name.value)
    category.description = body.description
      ? vo(body.description)
      : category.description
    return result(category)
  }

  if (pathname === '/product-models') {
    if (method === 'GET') return result(database.productModels)
    const item: ProductModel = {
      id: id('model'),
      name: vo(body.name),
      categoryId: body.categoryId,
      suggestedPrice: money(Number(body.suggestedPrice ?? 0)),
      description: body.description ? vo(body.description) : undefined,
      photoUrl: body.photoUrl ? vo(body.photoUrl) : undefined,
      status: body.status ?? 'ACTIVE'
    }
    database.productModels.push(item)
    return result(item, 201)
  }
  if (pathname === '/product-models/images/upload-url' && method === 'POST') {
    const key = `product-models/${id('img')}.jpg`
    return result({
      url: 'http://localhost:4010/media',
      fields: { key },
      key,
      publicUrl: `http://localhost:4010/media/files/${key}`,
      expiresAt: Math.floor(Date.now() / 1000) + 300
    })
  }
  if (pathname.startsWith('/product-models/')) {
    const item = database.productModels.find(
      (entry) => entry.id === pathname.split('/')[2]
    )
    if (!item) return notFound()
    if (method === 'DELETE') {
      database.productModels = database.productModels.filter(
        (entry) => entry.id !== item.id
      )
      return noContent()
    }
    item.name = vo(body.name ?? item.name.value)
    item.categoryId = body.categoryId ?? item.categoryId
    item.suggestedPrice = money(
      Number(body.suggestedPrice ?? item.suggestedPrice.value)
    )
    item.description = body.description
      ? vo(body.description)
      : item.description
    item.photoUrl = body.photoUrl ? vo(body.photoUrl) : item.photoUrl
    item.status = body.status ?? item.status
    return result(item)
  }

  if (pathname === '/batches') {
    if (method === 'GET') return result(database.batches.map(batchDto))
    const newBatch: Batch = {
      id: id('batch'),
      supplierId: body.supplierId,
      arrivalDate: body.arrivalDate
    }
    database.batches.push(newBatch)
    for (const entry of body.entries ?? []) {
      const modelId = entry.modelId ?? id('model')
      if (!database.productModels.some((item) => item.id === modelId)) {
        database.productModels.push({
          id: modelId,
          name: vo(entry.modelName ?? 'Novo modelo'),
          categoryId: entry.categoryId ?? database.categories[0].id,
          suggestedPrice: money(Number(entry.salePrice ?? 0)),
          photoUrl: entry.photoUrl ? vo(entry.photoUrl) : undefined,
          status: 'ACTIVE'
        })
      }
      for (let index = 0; index < Number(entry.quantity ?? 1); index += 1) {
        database.products.push({
          id: id('prod'),
          serialNumber: vo(entry.serialNumber ?? `MOCK-${Date.now()}-${index}`),
          modelId,
          batchId: newBatch.id,
          unitCost: money(Number(entry.unitCost ?? 0)),
          salePrice: money(Number(entry.salePrice ?? 0)),
          status: 'IN_STOCK'
        })
      }
    }
    return result(batchDto(newBatch), 201)
  }
  if (pathname.startsWith('/batches/')) {
    const batchId = pathname.split('/')[2]
    database.batches = database.batches.filter((item) => item.id !== batchId)
    database.products = database.products.filter(
      (product) => product.batchId !== batchId
    )
    return noContent()
  }

  if (pathname === '/products/available/in-stock') {
    return result(
      database.products.filter((product) => product.status === 'IN_STOCK')
    )
  }
  if (pathname.startsWith('/products/')) {
    const product = database.products.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!product) return notFound()
    product.salePrice = body.salePrice
      ? money(Number(body.salePrice))
      : product.salePrice
    product.status = pathname.endsWith('/sell')
      ? 'SOLD'
      : (body.status ?? product.status)
    return result(product)
  }

  if (pathname === '/customers') {
    if (method === 'GET') return result(database.customers)
    const customer: Customer = {
      id: id('cust'),
      name: vo(body.name),
      phone: vo(body.phone)
    }
    database.customers.push(customer)
    return result(customer, 201)
  }
  if (pathname.startsWith('/customers/')) {
    const customer = database.customers.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!customer) return notFound()
    if (method === 'DELETE') {
      database.customers = database.customers.filter(
        (item) => item.id !== customer.id
      )
      return noContent()
    }
    customer.name = vo(body.name ?? customer.name.value)
    customer.phone = vo(body.phone ?? customer.phone.value)
    return result(customer)
  }

  if (pathname === '/sales/available-products')
    return result(availableProducts())
  if (pathname === '/sales') {
    const selectedProducts = productsById(body.productIds ?? [])
    const sale: Sale = {
      id: id('sale'),
      customerId: body.customerId,
      resellerId: user.id,
      productIds: body.productIds ?? [],
      saleDate: body.saleDate ?? new Date().toISOString(),
      totalAmount: money(
        selectedProducts.reduce(
          (sum, product) => sum + Number(product.salePrice.value),
          0
        )
      ),
      paymentMethod: body.paymentMethod ?? 'PIX',
      numberInstallments: vo(Number(body.numberInstallments ?? 1)),
      installmentsInterval: vo(Number(body.installmentsInterval ?? 0)),
      installmentsPaid: vo(0),
      status: 'PENDING'
    }
    updateProductOwnership(sale.productIds, 'SOLD', user.id)
    database.sales.unshift(sale)
    return result(saleDto(sale), 201)
  }
  if (pathname.startsWith('/sales/')) {
    const sale = database.sales.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!sale) return notFound()
    if (method === 'GET') return result(saleDto(sale))
    if (method === 'DELETE') {
      updateProductOwnership(sale.productIds, 'IN_STOCK')
      database.sales = database.sales.filter((item) => item.id !== sale.id)
      return noContent()
    }
    if (pathname.endsWith('/confirm')) sale.status = 'CONFIRMED'
    else if (pathname.endsWith('/installments/mark-paid'))
      sale.installmentsPaid = vo(
        Number(body.installmentsPaid ?? sale.installmentsPaid.value + 1)
      )
    else if (pathname.endsWith('/status'))
      sale.status = body.status ?? sale.status
    else {
      sale.paymentMethod = body.paymentMethod ?? sale.paymentMethod
      sale.saleDate = body.saleDate ?? sale.saleDate
      sale.numberInstallments = vo(
        Number(body.numberInstallments ?? sale.numberInstallments.value)
      )
      sale.installmentsInterval = vo(
        Number(body.installmentsInterval ?? sale.installmentsInterval.value)
      )
    }
    return result(saleDto(sale))
  }

  if (pathname === '/shipments') {
    const shipment: Shipment = {
      id: id('ship'),
      resellerId: body.resellerId,
      createdAt: new Date().toISOString(),
      status: 'PENDING',
      productIds: body.items ?? body.productIds ?? []
    }
    updateProductOwnership(shipment.productIds, 'ASSIGNED', shipment.resellerId)
    database.shipments.unshift(shipment)
    return result(shipmentDto(shipment), 201)
  }
  if (pathname.startsWith('/shipments/')) {
    const shipment = database.shipments.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!shipment) return notFound()
    if (method === 'DELETE') {
      updateProductOwnership(shipment.productIds, 'IN_STOCK')
      database.shipments = database.shipments.filter(
        (item) => item.id !== shipment.id
      )
      return noContent()
    }
    shipment.status = body.status ?? shipment.status
    return result(shipmentDto(shipment))
  }

  if (pathname === '/returns') {
    if (method === 'GET') return result(database.returns.map(returnDto))
    const item: ReturnRequest = {
      id: id('ret'),
      resellerId: body.resellerId ?? user.id,
      createdAt: new Date().toISOString(),
      status: 'PENDING',
      items: (body.productIds ?? []).map((productId: string) => ({
        productId,
        status: 'PENDING' as ItemStatus
      }))
    }
    database.returns.unshift(item)
    return result(returnDto(item), 201)
  }
  if (pathname.startsWith('/returns/reseller/')) {
    const resellerId = pathname.split('/').at(-1)
    return result(
      database.returns
        .filter((item) => item.resellerId === resellerId)
        .map(returnDto)
    )
  }
  if (pathname.startsWith('/returns/')) {
    const item = database.returns.find(
      (entry) => entry.id === pathname.split('/')[2]
    )
    if (!item) return notFound()
    if (method === 'DELETE') {
      database.returns = database.returns.filter(
        (entry) => entry.id !== item.id
      )
      return noContent()
    }
    if (pathname.endsWith('/items'))
      applyDecisions(item, body.decisions ?? [], 'RETURNED')
    else if (pathname.endsWith('/cancel'))
      applyStatus(item, 'CANCELLED', 'RETURNED')
    else if (pathname.endsWith('/status'))
      applyStatus(item, body.status, 'RETURNED')
    return result(returnDto(item))
  }

  if (pathname === '/ownership-transfers') {
    if (method === 'GET') return result(database.transfers.map(transferDto))
    const transfer: Transfer = {
      id: id('trans'),
      items: (body.productIds ?? []).map((productId: string) => ({
        productId,
        status: 'PENDING' as ItemStatus
      })),
      fromResellerId: body.fromResellerId ?? user.id,
      toResellerId: body.toResellerId,
      transferDate: new Date().toISOString(),
      status: 'PENDING',
      correctsId: body.correctsId
    }
    database.transfers.unshift(transfer)
    return result(transferDto(transfer), 201)
  }
  if (pathname.startsWith('/ownership-transfers/')) {
    const transfer = database.transfers.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!transfer) return notFound()
    if (method === 'DELETE') {
      database.transfers = database.transfers.filter(
        (item) => item.id !== transfer.id
      )
      return noContent()
    }
    if (pathname.endsWith('/items'))
      applyDecisions(transfer, body.decisions ?? [], 'FINISHED')
    else if (pathname.endsWith('/cancel'))
      applyStatus(transfer, 'CANCELLED', 'FINISHED')
    else if (pathname.endsWith('/status')) {
      if (body.status === 'FINISHED') {
        for (const i of transfer.items.filter((x) => x.status === 'ACCEPTED')) {
          const p = database.products.find((x) => x.id === i.productId)
          if (p) p.ownerId = transfer.toResellerId
        }
      }
      applyStatus(transfer, body.status, 'FINISHED')
    }
    return result(transferDto(transfer))
  }

  if (pathname === '/inventory/current') return result(inventoryFor(user.id))
  if (pathname.startsWith('/inventory/'))
    return result(inventoryFor(pathname.split('/')[2]))

  if (pathname === '/users') {
    if (method === 'GET') return result(database.users)
    const newUser: User = {
      ...database.users[0],
      id: id('user'),
      name: vo(body.name ?? 'Nova'),
      surname: vo(body.surname ?? 'Revendedora'),
      email: vo(body.email ?? `user-${Date.now()}@preciosas.local`),
      phone: vo(body.phone ?? '+5511000000000'),
      role: body.role ?? 'RESELLER',
      status: body.status ?? 'ACTIVE'
    }
    database.users.push(newUser)
    return result(newUser, 201)
  }
  if (pathname === '/users/signup') {
    const newUser: User = {
      ...database.users[0],
      id: id('user'),
      name: vo(body.name ?? 'Cadastro'),
      surname: vo(body.surname ?? 'Pendente'),
      email: vo(body.email ?? `signup-${Date.now()}@preciosas.local`),
      phone: vo(body.phone ?? '+5511000000000'),
      role: 'UNASSIGNED',
      status: 'PENDING'
    }
    database.users.push(newUser)
    return result(newUser, 201)
  }
  if (pathname === '/users/pending')
    return result(database.users.filter((user) => user.status === 'PENDING'))
  if (pathname.startsWith('/users/')) {
    const targetUser = database.users.find(
      (item) => item.id === pathname.split('/')[2]
    )
    if (!targetUser) return notFound()
    if (pathname.endsWith('/products'))
      return result(
        inventoryFor(targetUser.id).flatMap((item) => item.products)
      )
    if (method === 'DELETE' || pathname.endsWith('/disable'))
      targetUser.status = 'DISABLED'
    else if (pathname.endsWith('/role'))
      targetUser.role = body.role ?? targetUser.role
    else if (pathname.endsWith('/status'))
      targetUser.status = body.status ?? targetUser.status
    else {
      targetUser.name = vo(body.name ?? targetUser.name.value)
      targetUser.surname = vo(body.surname ?? targetUser.surname.value)
      targetUser.phone = vo(body.phone ?? targetUser.phone.value)
    }
    return result(targetUser)
  }

  const adminResponse = adminKpi(pathname)
  if (adminResponse) return adminResponse

  const mySpaceResponse = mySpaceKpi(pathname, user.id)
  if (mySpaceResponse) return mySpaceResponse

  return notFound(`Endpoint mock não implementado: ${method} ${pathname}`)
}

function toHttpResponse(response: MockResult) {
  if (response.status === 204) {
    return new HttpResponse(null, { status: 204 })
  }

  return HttpResponse.json(response.body, { status: response.status ?? 200 })
}

export const handlers = [
  http.post('/api/auth/login', async ({ request }) => {
    const body = await readBody(request)
    const email = String(body.email ?? 'admin@preciosas.local')
    currentUserId =
      database.users.find((user) => user.email.value === email)?.id ??
      'user-admin'
    return new HttpResponse(null, { status: 204 })
  }),
  http.post('/api/auth/logout', () => {
    currentUserId = 'user-admin'
    return new HttpResponse(null, { status: 204 })
  }),
  http.post('/api/auth/forgot-password', async ({ request }) =>
    toHttpResponse(await route('/auth/forgot-password', request))
  ),
  http.post('/api/auth/reset-password', async ({ request }) =>
    toHttpResponse(await route('/auth/reset-password', request))
  ),
  http.all('/api/backend/*', async ({ request }) => {
    const url = new URL(request.url)
    const pathname = url.pathname.replace(/^\/api\/backend/, '') || '/'
    return toHttpResponse(await route(pathname, request))
  })
]
