import { randomUUID, type UUID } from 'crypto'
import type { CatalogQueryRepository } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { PromotionKind } from '@/modules/promotion/domain/promotion.types'
import type {
  PromotionAdminRepository,
  PromotionTargetView,
  PromotionView
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import type { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

export const NOW = new Date('2026-12-06T12:00:00Z')
export const HOUR = 3_600_000
export const at = (offsetHours: number) =>
  new Date(NOW.getTime() + offsetHours * HOUR)

export const MODEL = randomUUID() as UUID
export const MODEL_2 = randomUUID() as UUID
export const CATEGORY = randomUUID() as UUID

export const ADMIN: UserPayload = {
  id: randomUUID() as UUID,
  email: 'adm@example.com',
  role: Role.ADMIN,
  status: UserStatus.ACTIVE,
  name: 'Adm'
}

/** Preço base por modelo: MODEL custa 240,00, MODEL_2 custa 100,00. */
export const makeCatalog = (): Pick<
  CatalogQueryRepository,
  'findPricesByModelIds'
> => ({
  findPricesByModelIds: async (ids) =>
    [
      { modelId: MODEL, categoryId: CATEGORY, suggestedPrice: '240.00' },
      { modelId: MODEL_2, categoryId: CATEGORY, suggestedPrice: '100.00' }
    ].filter((r) => ids.includes(r.modelId))
})

export const makeTarget = (
  over: Partial<PromotionTargetView> = {}
): PromotionTargetView => ({
  id: randomUUID() as UUID,
  productModelId: MODEL,
  productModelName: 'Anel',
  categoryId: null,
  categoryName: null,
  basePrice: '240.00',
  value: '160.00',
  unitLimit: 10,
  unitsConsumed: 0,
  reserved: 0,
  ...over
})

export const makeView = (over: Partial<PromotionView> = {}): PromotionView => ({
  id: randomUUID() as UUID,
  name: 'Black Friday',
  kind: PromotionKind.FIXED_PRICE,
  startsAt: at(-1),
  endsAt: at(48),
  endedAt: null,
  createdBy: ADMIN.id,
  createdAt: at(-5),
  targets: [makeTarget()],
  campaignId: null,
  campaignName: null,
  ...over
})

/** Repositório administrativo em memória. */
export class FakeAdminRepo implements PromotionAdminRepository {
  rows = new Map<UUID, PromotionView>()
  knownCategories: UUID[] = [CATEGORY]
  lastPage?: unknown

  seed(view: PromotionView) {
    this.rows.set(view.id, view)
    return view
  }

  async create(input: {
    name: string
    kind: PromotionKind
    startsAt: Date
    endsAt: Date
    createdBy: UUID
    campaignId?: UUID | null
    targets: {
      productModelId: UUID | null
      categoryId: UUID | null
      value: string
      unitLimit: number | null
    }[]
  }): Promise<UUID> {
    const id = randomUUID() as UUID
    this.rows.set(
      id,
      makeView({
        id,
        name: input.name,
        kind: input.kind,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        endedAt: null,
        createdBy: input.createdBy,
        createdAt: NOW,
        campaignId: input.campaignId ?? null,
        targets: input.targets.map((t) =>
          makeTarget({ ...t, id: randomUUID() as UUID })
        )
      })
    )
    return id
  }

  async update(
    id: UUID,
    patch: {
      name?: string
      kind?: PromotionKind
      startsAt?: Date
      endsAt?: Date
      targets?: {
        id?: UUID
        productModelId: UUID | null
        categoryId: UUID | null
        value: string
        unitLimit: number | null
      }[]
    },
    _now?: Date
  ): Promise<void> {
    const row = this.rows.get(id) as PromotionView
    const { targets, ...rest } = patch
    const next: PromotionView = { ...row, ...rest }
    if (targets) {
      next.targets = targets.map((t) => {
        const old = row.targets.find((o) => o.id === t.id)
        return makeTarget({
          ...(old ?? {}),
          ...t,
          id: (t.id ?? randomUUID()) as UUID
        })
      })
    }
    this.rows.set(id, next)
  }

  async end(id: UUID, now: Date): Promise<void> {
    const row = this.rows.get(id) as PromotionView
    this.rows.set(id, { ...row, endedAt: now })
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
}
