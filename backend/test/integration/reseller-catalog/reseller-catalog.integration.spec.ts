import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { generateCatalogCode } from '@/modules/reseller-catalog/domain/catalog-code'
import { ResellerCatalogTypeOrmRepository } from '@/modules/reseller-catalog/infra/reseller-catalog.typeorm.repository'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { UserTypeOrmRepository } from '@/shared/infra/persistence/typeorm/user/user.typeorm.repository'
import { makeDomainUser } from '../../unit/user/user-fixtures'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Link de catálogo da revendedora contra Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 reseller-catalog.integration
 */
const d = pgEnabled ? describe : describe.skip

d('ResellerCatalogTypeOrmRepository (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: ResellerCatalogTypeOrmRepository
  const categoryId = randomUUID()

  const usuaria = async (
    o: { name?: string; phone?: string; role?: string; status?: string } = {}
  ): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status)
       VALUES ($1, $2, 'Sobrenome', $3, $4, 'x', $5, 'Rua', $6)`,
      [
        id,
        o.name ?? 'Maria',
        o.phone ?? '11912345678',
        `${id}@teste.local`,
        o.role ?? 'RESELLER',
        o.status ?? 'ACTIVE'
      ]
    )
    return id
  }

  const comLink = async (o: Parameters<typeof usuaria>[0] = {}) => {
    const id = await usuaria(o)
    const code = generateCatalogCode()
    await repo.setCode(id, code)
    return { id, code }
  }

  const modelo = async (): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, $2, $3, 10, 'x', $4)`,
      [id, `Peça ${id.slice(0, 6)}`, categoryId, `peca-${id}`]
    )
    return id
  }

  const peca = async (
    model: UUID,
    status: 'ASSIGNED' | 'IN_STOCK' | 'SOLD',
    resellerId: UUID
  ) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 5, 10, $5)`,
      [id, `SN-${id}`, model, randomUUID(), status]
    )
    await ds.query(
      `INSERT INTO inventories (reseller_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [resellerId]
    )
    await ds.query(
      `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
      [resellerId, id]
    )
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    repo = new ResellerCatalogTypeOrmRepository(ds)
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [categoryId]
    )
  })
  afterAll(async () => {
    await drop?.()
  })

  it('findActiveOwner acha a dona ativa e devolve só o primeiro nome', async () => {
    const { id, code } = await comLink({ name: 'Ana Paula' })
    expect(await repo.findActiveOwner(code)).toEqual({
      resellerId: id,
      firstName: 'Ana',
      phone: '11912345678'
    })
    expect(await repo.getCode(id)).toBe(code)
  })

  it('devolve null para inativa, papel trocado, telefone inválido, código trocado e código desativado', async () => {
    for (const o of [
      { status: 'DISABLED' },
      { status: 'PENDING' },
      { role: 'ASSISTANT' },
      { phone: '123' }
    ]) {
      const { code } = await comLink(o)
      expect(await repo.findActiveOwner(code)).toBeNull()
    }

    const { id, code } = await comLink()
    const next = generateCatalogCode()
    await repo.setCode(id, next)
    expect(await repo.findActiveOwner(code)).toBeNull()
    expect(await repo.findActiveOwner(next)).not.toBeNull()

    await repo.setCode(id, null)
    expect(await repo.getCode(id)).toBeNull()
    expect(await repo.findActiveOwner(next)).toBeNull()
  })

  it('código fora do padrão: null sem consultar o banco', async () => {
    const query = jest.spyOn(ds, 'query')
    for (const bad of ['', 'ABCDEFGH2345', 'a'.repeat(10_000), "' OR 1=1 --"])
      expect(await repo.findActiveOwner(bad)).toBeNull()
    expect(query).not.toHaveBeenCalled()
    query.mockRestore()
  })

  it('findHeldModelIds: só ASSIGNED dela; ignora SOLD, IN_STOCK e de outra revendedora', async () => {
    const dona = await usuaria()
    const outra = await usuaria()
    const [dela, vendida, emEstoque, daOutra, semPeca] = [
      await modelo(),
      await modelo(),
      await modelo(),
      await modelo(),
      await modelo()
    ]
    await peca(dela, 'ASSIGNED', dona)
    await peca(dela, 'ASSIGNED', dona)
    await peca(vendida, 'SOLD', dona)
    await peca(emEstoque, 'IN_STOCK', dona)
    await peca(daOutra, 'ASSIGNED', outra)

    expect(
      await repo.findHeldModelIds(dona, [
        dela,
        vendida,
        emEstoque,
        daOutra,
        semPeca
      ])
    ).toEqual(new Set([dela]))
    expect(await repo.findHeldModelIds(dona, [])).toEqual(new Set())
  })

  it('catálogo com escopo: lista, ?campaign=, slug e categorias só com o estoque dela', async () => {
    const catalog = new CatalogTypeOrmQueryRepository(ds)
    const dona = await usuaria()
    const outra = await usuaria()
    const [dela, daOutra] = [await modelo(), await modelo()]
    await peca(dela, 'ASSIGNED', dona)
    await peca(daOutra, 'ASSIGNED', outra)
    await ds.query(
      `UPDATE product_models SET published_at = '2020-01-01' WHERE id = ANY($1::uuid[])`,
      [[dela, daOutra]]
    )
    for (const id of [dela, daOutra])
      await ds.query(
        `INSERT INTO product_model_images (id, product_model_id, url, position)
         VALUES ($1, $2, 'https://img.example/x.jpg', 0)`,
        [randomUUID(), id]
      )
    const campaignId = randomUUID()
    const promotionId = randomUUID()
    await ds.query(
      `INSERT INTO campaigns (id, name, slug, starts_at, ends_at, palette, header_mode, title, created_by)
       VALUES ($1, 'Natal', 'natal', '2020-01-01', '2099-01-01', 'vinho', 'TEXT', 'T', $2)`,
      [campaignId, dona]
    )
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by, campaign_id)
       VALUES ($1, 'P', 'PERCENT_OFF', '2020-01-01', '2099-01-01', $2, $3)`,
      [promotionId, dona, campaignId]
    )
    await ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, value) VALUES ($1, $2, 10)`,
      [randomUUID(), promotionId]
    )

    const ids = async (campaignSlug?: string, resellerId?: UUID) => {
      const { items, total } = await catalog.list({
        campaignSlug,
        resellerId,
        page: 1,
        limit: 48
      })
      expect(total).toBe(items.length)
      return items.map((i) => i.modelId).sort()
    }
    expect(await ids(undefined, dona)).toEqual([dela])
    expect(await ids('natal', dona)).toEqual([dela])
    expect(await ids('natal')).toEqual(expect.arrayContaining([dela, daOutra]))
    expect(await catalog.findBySlug(`peca-${dela}`, dona)).not.toBeNull()
    expect(await catalog.findBySlug(`peca-${daOutra}`, dona)).toBeNull()
    expect(await catalog.listCategories(dona)).toEqual([
      { id: categoryId, name: 'Anéis' }
    ])
    expect(await catalog.listCategories(await usuaria())).toEqual([])
    // As FKs de autoria impediriam o `DELETE FROM users` de outro teste.
    for (const table of ['promotion_targets', 'promotions', 'campaigns'])
      await ds.query(`DELETE FROM ${table}`)
  })

  it('a restrição de orders aceita CATALOG_LINK', async () => {
    const customerId = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente', '11987654321')`,
      [customerId]
    )
    const insert = (assignedBy: string, code: string) =>
      ds.query(
        `INSERT INTO orders (id, code, customer_id, assigned_by, items_key)
         VALUES ($1, $2, $3, $4, 'k')`,
        [randomUUID(), code, customerId, assignedBy]
      )
    await insert('CATALOG_LINK', 'AAAAAA')
    await expect(insert('OUTRO', 'BBBBBB')).rejects.toThrow(
      'CHK_orders_assigned_by'
    )
  })

  it('dois usuários não podem ter o mesmo código; vários sem código, sim', async () => {
    await usuaria()
    await usuaria()
    const { code } = await comLink()
    await expect(repo.setCode(await usuaria(), code)).rejects.toThrow(
      'IDX_users_catalog_code'
    )
  })

  it('respostas de usuário (lista e detalhe) não têm catalogCode; gravar a usuária o preserva', async () => {
    const users = new UserTypeOrmRepository(ds.getRepository(UserTypeOrmEntity))
    // Só a usuária criada aqui tem um endereço que o mapper sabe ler.
    await ds.query(`DELETE FROM users`)
    const { id } = await users.create(makeDomainUser())
    const code = generateCatalogCode()
    await repo.setCode(id, code)
    const detail = (await users.findById(id))!
    const page = await users.findPage({
      page: 1,
      pageSize: 50,
      sort: 'fullName'
    } as never)
    for (const response of [detail, await users.findAll(), page])
      expect(JSON.stringify(response)).not.toContain(code)

    await users.update(detail)
    expect(await repo.getCode(id)).toBe(code)
  })
})
