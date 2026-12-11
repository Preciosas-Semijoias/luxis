import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner'
import { GetAllCategoryUseCase } from '@/modules/category/application/use-cases/get-all-category.use-case'
import { FavoriteCountsService } from '@/modules/favorite/application/services/favorite-counts.service'
import { GetAllProductModelAssistantStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model-assistant.strategy'
import { GetAllProductModelResellerStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model-reseller.strategy'
import { GetAllProductModelAdminStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model-admin.strategy'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import type { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CategoryTypeOrmRepository } from '@/shared/infra/persistence/typeorm/category/category.typeorm.repository'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Indicador de favoritos nas listagens do admin (Postgres REAL migrado):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 favorite-admin-indicator
 */
const noPromotionPricing = {
  resolveForCatalog: async () => new Map()
} as never

const d = pgEnabled ? describe : describe.skip

const admin = {
  id: randomUUID(),
  role: Role.ADMIN,
  status: UserStatus.ACTIVE
} as UserPayload
const assistant = { ...admin, role: Role.ASSISTANT } as UserPayload

d('indicador de favoritos nas listagens do admin (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let models: GetAllProductModelAdminStrategy
  let categories: GetAllCategoryUseCase
  const catA = randomUUID() as UUID
  const catB = randomUUID() as UUID
  const catVazia = randomUUID() as UUID

  const categoria = (id: UUID, name: string) =>
    ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, $2, 'ACTIVE')`,
      [id, name]
    )

  const modelo = async (category: UUID, name: string): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, status)
       VALUES ($1, $2, $3, 100, 'https://cdn.test/a.jpg', $4, 'ACTIVE')`,
      [id, name, category, `s-${id.slice(0, 8)}`]
    )
    return id
  }

  const logada = async (modelId: UUID) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone, email, cognito_sub, status)
       VALUES ($1, 'Maria', $2, $3, $4, 'ACTIVE')`,
      [
        id,
        `119${Math.floor(10000000 + Math.random() * 89999999)}`,
        `${id}@t.local`,
        randomUUID()
      ]
    )
    await ds.query(
      `INSERT INTO customer_favorites (customer_id, product_model_id) VALUES ($1, $2)`,
      [id, modelId]
    )
    return id
  }
  const anonima = (modelId: UUID, visitor = randomUUID()) =>
    ds.query(
      `INSERT INTO anonymous_favorites (visitor_id, product_model_id) VALUES ($1, $2)`,
      [visitor, modelId]
    )

  let top: UUID
  let semFav: UUID

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await categoria(catA, 'Brincos')
    await categoria(catB, 'Colares')
    await categoria(catVazia, 'Sem Favoritos')
    top = await modelo(catA, 'Top')
    const outro = await modelo(catA, 'Outro')
    const colar = await modelo(catB, 'Colar')
    semFav = await modelo(catVazia, 'Sem')
    // Top: 2 logadas + 3 anônimas; Outro: 1 anônima; Colar: 1 logada.
    await logada(top)
    await logada(top)
    for (let i = 0; i < 3; i++) await anonima(top)
    await anonima(outro)
    await logada(colar)
    const counts = new FavoriteCountsService(ds)
    models = new GetAllProductModelAdminStrategy(
      new ProductModelTypeOrmRepository(
        ds.getRepository(ProductModelTypeOrmEntity)
      ),
      counts,
      noPromotionPricing
    )
    categories = new GetAllCategoryUseCase(
      new CategoryTypeOrmRepository(ds.getRepository(CategoryTypeOrmEntity)),
      counts
    )
  })

  afterAll(async () => {
    await drop()
  })

  it('modelos: devolve logged/anonymous/total certos e 0/0/0 para quem ninguém favoritou', async () => {
    const list = await models.execute(admin)
    const by = new Map(list.map((m) => [m.id, m]))
    expect((by.get(top) as { favorites: unknown }).favorites).toEqual({
      logged: 2,
      anonymous: 3,
      total: 5
    })
    expect((by.get(semFav) as { favorites: unknown }).favorites).toEqual({
      logged: 0,
      anonymous: 0,
      total: 0
    })
    // Só números: nada de listas ou identificadores de quem favoritou.
    expect(
      Object.keys((by.get(top) as { favorites: object }).favorites).sort()
    ).toEqual(['anonymous', 'logged', 'total'])
  })

  it('categorias: soma dos modelos sem duplicar; categoria sem favorito zerada', async () => {
    const list = (await categories.execute(admin)) as Array<{
      id: UUID
      favorites: unknown
    }>
    const by = new Map(list.map((c) => [c.id, c.favorites]))
    expect(by.get(catA)).toEqual({ logged: 2, anonymous: 4, total: 6 })
    expect(by.get(catB)).toEqual({ logged: 1, anonymous: 0, total: 1 })
    expect(by.get(catVazia)).toEqual({ logged: 0, anonymous: 0, total: 0 })
  })

  it('categorias: quem não é admin não recebe o indicador', async () => {
    const list = await categories.execute(assistant)
    expect(list.length).toBeGreaterThan(0)
    for (const c of list) expect(c).not.toHaveProperty('favorites')
    const semUsuario = await categories.execute()
    for (const c of semUsuario) expect(c).not.toHaveProperty('favorites')
  })

  it('modelos: quem não é admin não recebe `favorites` (assistente e revendedora)', async () => {
    const repository = new ProductModelTypeOrmRepository(
      ds.getRepository(ProductModelTypeOrmEntity)
    )
    const reseller = { ...admin, role: Role.RESELLER } as UserPayload
    const casos = [
      await new GetAllProductModelAssistantStrategy(repository).execute(
        assistant
      ),
      await new GetAllProductModelResellerStrategy(repository).execute(reseller)
    ]
    for (const list of casos) {
      expect(list.length).toBeGreaterThan(0)
      for (const m of list) expect(m).not.toHaveProperty('favorites')
    }
    // E o admin estratégia recusa quem não é admin.
    await expect(models.execute(assistant)).rejects.toThrow(/Only admin/)
  })

  it('sem N+1: a contagem custa 2 consultas (uma por tabela) com 4 ou com 24 modelos', async () => {
    const spy = jest.spyOn(PostgresQueryRunner.prototype, 'query')
    const favoriteQueries = () =>
      spy.mock.calls.filter(([sql]) => /_favorites/.test(String(sql))).length
    const total = () => spy.mock.calls.length

    spy.mockClear()
    await models.execute(admin)
    const favoritosPequena = favoriteQueries()
    const totalPequena = total()

    for (let i = 0; i < 20; i++) {
      const m = await modelo(catB, `Extra ${i}`)
      await anonima(m)
    }

    spy.mockClear()
    const grande = await models.execute(admin)
    expect(grande.length).toBe(24)
    expect(favoriteQueries()).toBe(2)
    expect(favoritosPequena).toBe(2)
    // O total de consultas não cresce com o número de modelos.
    expect(total()).toBe(totalPequena)

    spy.mockClear()
    await categories.execute(admin)
    expect(favoriteQueries()).toBe(2)
    spy.mockRestore()
  })
})
