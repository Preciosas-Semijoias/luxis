import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { FavoriteCountsService } from '@/modules/favorite/application/services/favorite-counts.service'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PromotionTypeOrmRepository } from '@/modules/promotion/infra/promotion.typeorm.repository'
import { GetAllProductModelAdminStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model-admin.strategy'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import type { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Promoção vigente na listagem de modelos do admin (alimenta o previewer):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest --maxWorkers=1 admin-list-promotion
 */
const d = pgEnabled ? describe : describe.skip

const admin = {
  id: randomUUID(),
  role: Role.ADMIN,
  status: UserStatus.ACTIVE
} as UserPayload

d('listagem de modelos do admin: promoção vigente (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let strategy: GetAllProductModelAdminStrategy
  const cat = randomUUID() as UUID
  const userId = randomUUID()
  let promoted: UUID
  let plain: UUID
  const ENDS = new Date(Date.now() + 5 * 86_400_000)

  const modelo = async (name: string, price = 100): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, status)
       VALUES ($1, $2, $3, $4, 'https://cdn.test/a.jpg', $5, 'ACTIVE')`,
      [id, name, cat, price, `s-${id.slice(0, 8)}`]
    )
    return id
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [cat]
    )
    promoted = await modelo('Com promoção')
    plain = await modelo('Sem promoção')
    const promoId = randomUUID()
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES ($1, 'P', 'FIXED_PRICE', $2, $3, $4)`,
      [promoId, new Date(Date.now() - 86_400_000), ENDS, userId]
    )
    await ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, product_model_id, value, unit_limit)
       VALUES ($1, $2, $3, 80, NULL)`,
      [randomUUID(), promoId, promoted]
    )
    const pricing = new PricingService(
      new CatalogTypeOrmQueryRepository(ds),
      new PromotionTypeOrmRepository(ds),
      {} as never
    )
    strategy = new GetAllProductModelAdminStrategy(
      new ProductModelTypeOrmRepository(
        ds.getRepository(ProductModelTypeOrmEntity)
      ),
      new FavoriteCountsService(ds),
      pricing
    )
  })
  afterAll(async () => drop?.())

  it('traz `promotion` (preço, fim, restante) por modelo; null sem promoção', async () => {
    const list = await strategy.execute(admin)
    const by = new Map(list.map((m) => [m.id, m]))
    expect(by.get(promoted)?.promotion).toEqual({
      price: '80.00',
      endsAt: ENDS.toISOString(),
      remaining: null
    })
    expect(by.get(plain)?.promotion).toBeNull()
  })

  it('sem N+1: o número de consultas não cresce com os modelos', async () => {
    const spy = jest.spyOn(PostgresQueryRunner.prototype, 'query')
    const promoQueries = () =>
      spy.mock.calls.filter(([sql]) => /promotion/i.test(String(sql))).length
    spy.mockClear()
    await strategy.execute(admin)
    const smallTotal = spy.mock.calls.length
    const smallPromo = promoQueries()
    for (let i = 0; i < 20; i++) await modelo(`Extra ${i}`)
    spy.mockClear()
    expect((await strategy.execute(admin)).length).toBe(22)
    expect(spy.mock.calls.length).toBe(smallTotal)
    expect(promoQueries()).toBe(smallPromo)
    // Listagem (1) + favoritos (2, uma por tabela) + promoções (1) = 4 consultas.
    expect(smallTotal).toBe(4)
    expect(smallPromo).toBe(1)
    spy.mockRestore()
  })
})
