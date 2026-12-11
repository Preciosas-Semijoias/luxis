import { randomUUID, type UUID } from 'crypto'
import type { CatalogQueryRepository } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'
import type {
  CartRuleAdminRepository,
  CartRulePatch,
  CartRuleView,
  CartRuleWrite
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import type { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

export const NOW = new Date('2026-12-06T12:00:00Z')
export const HOUR = 3_600_000
export const at = (h: number) => new Date(NOW.getTime() + h * HOUR)

export const MODEL = randomUUID() as UUID
export const MODEL_2 = randomUUID() as UUID
export const CATEGORY = randomUUID() as UUID
export const CUSTOMER = randomUUID() as UUID

export const ADMIN: UserPayload = {
  id: randomUUID() as UUID,
  email: 'adm@example.com',
  role: Role.ADMIN,
  status: UserStatus.ACTIVE,
  name: 'Adm'
}

/** MODEL custa 100,00 e MODEL_2 custa 80,00 (ambos na categoria CATEGORY). */
export const makeCatalog = (): Pick<
  CatalogQueryRepository,
  'findPricesByModelIds'
> => ({
  findPricesByModelIds: async (ids) =>
    [
      { modelId: MODEL, categoryId: CATEGORY, suggestedPrice: '100.00' },
      { modelId: MODEL_2, categoryId: CATEGORY, suggestedPrice: '80.00' }
    ].filter((r) => ids.includes(r.modelId))
})

export const makeView = (over: Partial<CartRuleView> = {}): CartRuleView => ({
  id: randomUUID() as UUID,
  name: 'Dez por cento',
  kind: CartRuleKind.ORDER_DISCOUNT,
  code: null,
  startsAt: at(-1),
  endsAt: at(48),
  endedAt: null,
  scope: { models: [], categories: [], all: true },
  excludePromoted: false,
  stackable: true,
  priority: 100,
  maxUses: null,
  usesConsumed: 0,
  perCustomerUses: null,
  firstPurchaseOnly: false,
  minOrderTotal: null,
  minItems: null,
  params: { discountKind: 'PERCENT', value: '10.00' },
  customerIds: [],
  createdBy: ADMIN.id,
  createdAt: at(-5),
  reserved: 0,
  campaignId: null,
  campaignName: null,
  ...over
})

/** Corpo válido de criação (ORDER_DISCOUNT, 10%, escopo = catálogo todo). */
export const validBody = (over: Record<string, unknown> = {}) => ({
  name: 'Dez por cento',
  kind: 'ORDER_DISCOUNT',
  startsAt: new Date(Date.now() + HOUR).toISOString(),
  endsAt: new Date(Date.now() + 48 * HOUR).toISOString(),
  scope: { all: true },
  params: { discountKind: 'PERCENT', value: '10' },
  ...over
})

/** Repositório administrativo em memória (a semântica sob lock é testada no Postgres real). */
export class FakeCartRuleAdminRepo implements CartRuleAdminRepository {
  rows = new Map<UUID, CartRuleView>()
  knownCategories: UUID[] = [CATEGORY]
  knownCustomers: UUID[] = [CUSTOMER]
  lastPage?: unknown
  lastPatch?: CartRulePatch

  seed(view: CartRuleView) {
    this.rows.set(view.id, view)
    return view
  }

  async create(input: CartRuleWrite & { createdBy: UUID }): Promise<UUID> {
    const id = randomUUID() as UUID
    const { createdBy, ...w } = input
    this.rows.set(id, makeView({ ...w, id, createdBy, createdAt: NOW }))
    return id
  }

  async update(id: UUID, patch: CartRulePatch): Promise<void> {
    this.lastPatch = patch
    const { validatedKind: _k, ...rest } = patch
    this.rows.set(id, { ...(this.rows.get(id) as CartRuleView), ...rest })
  }

  async end(id: UUID, now: Date): Promise<void> {
    this.rows.set(id, {
      ...(this.rows.get(id) as CartRuleView),
      endedAt: now
    })
  }

  async findById(id: UUID) {
    return this.rows.get(id) ?? null
  }

  async findPage(filter: unknown) {
    this.lastPage = filter
    const items = [...this.rows.values()]
    return { items, total: items.length }
  }

  async findExistingCategoryIds(ids: UUID[]) {
    return ids.filter((i) => this.knownCategories.includes(i))
  }

  async findExistingCustomerIds(ids: UUID[]) {
    return ids.filter((i) => this.knownCustomers.includes(i))
  }
}
