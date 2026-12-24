import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import {
  PromotionKind,
  PromotionStatus
} from '@/modules/promotion/domain/promotion.types'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PromotionTypeOrmRepository } from '@/modules/promotion/infra/promotion.typeorm.repository'
import { GetPromotionUseCase } from '@/modules/promotion/application/use-cases/get-promotion.use-case'
import { UpdatePromotionUseCase } from '@/modules/promotion/application/use-cases/update-promotion.use-case'
import { PromotionAdminTypeOrmRepository } from '@/modules/promotion/infra/promotion-admin.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Repositório administrativo contra Postgres REAL (status calculado em SQL,
 * reservas, upsert de alvos):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 promotion-admin-repository
 */
const d = pgEnabled ? describe : describe.skip

d('PromotionAdminTypeOrmRepository (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: PromotionAdminTypeOrmRepository
  const userId = randomUUID() as UUID
  const customerId = randomUUID()
  const categoryId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const model2Id = randomUUID() as UUID
  const NOW = new Date('2026-12-06T12:00:00Z')
  const H = 3_600_000
  const at = (h: number) => new Date(NOW.getTime() + h * H)

  const create = (
    name: string,
    startsAt: Date,
    endsAt: Date,
    targets: {
      productModelId?: UUID | null
      categoryId?: UUID | null
      value?: string
      unitLimit?: number | null
    }[] = [{ productModelId: modelId, value: '50.00', unitLimit: 10 }],
    // categoria e catálogo todo só aceitam percentual (gatilho do banco)
    kind = targets.some((t) => !t.productModelId)
      ? PromotionKind.PERCENT_OFF
      : PromotionKind.FIXED_PRICE
  ) =>
    repo.create({
      name,
      kind,
      startsAt,
      endsAt,
      createdBy: userId,
      targets: targets.map((t) => ({
        productModelId: t.productModelId ?? null,
        categoryId: t.categoryId ?? null,
        value: t.value ?? '50.00',
        unitLimit: t.unitLimit ?? null
      }))
    })

  const item = async (
    targetId: string,
    status: string,
    quantity: number,
    by?: string
  ) => {
    const orderId = randomUUID()
    // uma cliente por pedido (o saldo tem teto por cliente), salvo se informada
    const buyer = by ?? randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cli','11912345678')
       ON CONFLICT (id) DO NOTHING`,
      [buyer]
    )
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, items_key, assigned_by, status)
       VALUES ($1,$2,$3,$4,'FALLBACK_ADMIN',$5)`,
      [
        orderId,
        orderId.slice(0, 6).toUpperCase(),
        buyer,
        orderId.replace(/-/g, ''),
        status
      ]
    )
    await ds.query(
      `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price, retired_quantity, promotion_target_id)
       VALUES ($1,$2,$3,$4,50,0,$5)`,
      [randomUUID(), orderId, modelId, quantity, targetId]
    )
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    repo = new PromotionAdminTypeOrmRepository(ds)
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1,'Anel Lua',$2,100,'foto','anel-lua'), ($3,'Anel Sol',$2,80,'foto','anel-sol')`,
      [modelId, categoryId, model2Id]
    )
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cli','11912345678')`,
      [customerId]
    )
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM order_items`)
    await ds.query(`DELETE FROM orders`)
    await ds.query(`DELETE FROM promotions`)
  })

  it('create + findById: nomes, preço base, consumido e reservado por alvo', async () => {
    const id = await create('Outono', at(-1), at(24), [
      { productModelId: modelId, value: '50.00', unitLimit: 10 },
      { categoryId, value: '10' }
    ])
    const view = await repo.findById(id)
    expect(view).toMatchObject({
      id,
      name: 'Outono',
      kind: PromotionKind.PERCENT_OFF,
      endedAt: null,
      createdBy: userId
    })
    expect(view?.startsAt).toEqual(at(-1))
    expect(view?.endsAt).toEqual(at(24))
    const byModel = view?.targets.find((t) => t.productModelId === modelId)
    const byCat = view?.targets.find((t) => t.categoryId === categoryId)
    expect(byModel).toMatchObject({
      productModelName: 'Anel Lua',
      basePrice: '100.00',
      value: '50.00',
      unitLimit: 10,
      unitsConsumed: 0,
      reserved: 0
    })
    expect(byCat).toMatchObject({
      categoryName: 'Anéis',
      basePrice: null,
      unitLimit: null
    })
    await item(byModel?.id as string, 'NEW', 3)
    await item(byModel?.id as string, 'CONTACTED', 2)
    await item(byModel?.id as string, 'CONFIRMED', 4)
    expect(
      (await repo.findById(id))?.targets.find((t) => t.productModelId)?.reserved
    ).toBe(5)
  })

  it('reservado do painel segue a mesma regra: NEW com mais de 48 horas não conta', async () => {
    const id = await create('Antiga', at(-1), at(24))
    const t = (await repo.findById(id))?.targets[0].id as string
    await item(t, 'NEW', 3)
    await item(t, 'CONTACTED', 4)
    await ds.query(`UPDATE orders SET created_at = now() - interval '49 hours'`)
    await item(t, 'NEW', 2)
    expect((await repo.findById(id))?.targets[0].reserved).toBe(6)
    const page = await repo.findPage({ page: 1, limit: 10 }, new Date())
    expect(page.items[0].targets[0].reserved).toBe(6)
  })

  it('findById de id inexistente devolve null', async () => {
    expect(await repo.findById(randomUUID() as UUID)).toBeNull()
  })

  it('update: nome/datas e upsert de alvos (mantém o consumido, apaga o que saiu)', async () => {
    const id = await create('A', at(5), at(30), [
      { productModelId: modelId, value: '50.00', unitLimit: 10 },
      { productModelId: model2Id, value: '40.00' }
    ])
    const [t1] = (await repo.findById(id))?.targets ?? []
    await ds.query(
      `UPDATE promotion_targets SET units_consumed = 4 WHERE id = $1`,
      [t1.id]
    )
    await repo.update(
      id,
      {
        name: 'B',
        // trocar o tipo com alvo de categoria: os alvos saem e voltam, mesmo id e consumido
        kind: PromotionKind.PERCENT_OFF,
        endsAt: at(40),
        targets: [
          {
            id: t1.id,
            productModelId: t1.productModelId,
            categoryId: null,
            value: '45.00',
            unitLimit: 20
          },
          { categoryId, productModelId: null, value: '5', unitLimit: null }
        ]
      },
      NOW
    )
    const view = await repo.findById(id)
    expect(view?.name).toBe('B')
    expect(view?.kind).toBe(PromotionKind.PERCENT_OFF)
    expect(view?.endsAt).toEqual(at(40))
    expect(view?.startsAt).toEqual(at(5))
    expect(view?.targets).toHaveLength(2)
    const kept = view?.targets.find((t) => t.id === t1.id)
    expect(kept).toMatchObject({
      value: '45.00',
      unitLimit: 20,
      unitsConsumed: 4
    })
    expect(view?.targets.some((t) => t.productModelId === model2Id)).toBe(false)
    expect(view?.targets.some((t) => t.categoryId === categoryId)).toBe(true)
  })

  describe('edição reconferida sob lock', () => {
    const startNow = (id: UUID) =>
      ds.query(`UPDATE promotions SET starts_at = $2 WHERE id = $1`, [
        id,
        at(-2)
      ])
    const targetRows = (id: UUID) =>
      ds.query(
        `SELECT id, value::text AS value, unit_limit, units_consumed, product_model_id
           FROM promotion_targets WHERE promotion_id = $1 ORDER BY id`,
        [id]
      ) as Promise<
        {
          id: string
          value: string
          unit_limit: number | null
          units_consumed: number
        }[]
      >
    const write = (
      t: { id: string },
      over: { value?: string; unitLimit?: number | null } = {}
    ) => ({
      id: t.id as UUID,
      productModelId: modelId,
      categoryId: null,
      value: over.value ?? '50.00',
      unitLimit: over.unitLimit === undefined ? 10 : over.unitLimit
    })

    it('começou entre a leitura e a gravação: alvos, valor e tipo ficam como estavam', async () => {
      const id = await create('Corrida', at(5), at(30), [
        { productModelId: modelId, value: '50.00', unitLimit: 10 },
        { productModelId: model2Id, value: '40.00', unitLimit: 5 }
      ])
      const before = await targetRows(id)
      await startNow(id) // a leitura do caso de uso ainda dizia "agendada"
      const [t1] = before
      await expect(
        repo.update(
          id,
          {
            kind: PromotionKind.PERCENT_OFF,
            startsAt: at(8),
            targets: [{ ...write(t1), value: '5' }]
          },
          NOW
        )
      ).rejects.toBeInstanceOf(ConflictException)
      await expect(
        repo.update(id, { targets: [write(t1, { value: '1.00' })] }, NOW)
      ).rejects.toThrow(/já começou/)
      expect(await targetRows(id)).toEqual(before)
      expect((await repo.findById(id))?.kind).toBe(PromotionKind.FIXED_PRICE)
    })

    it('caso de uso: início passa entre a validação e a gravação, nada muda e o consumo fica', async () => {
      const id = await create('Corrida 2', at(5), at(30))
      const [t1] = await targetRows(id)
      await item(t1.id, 'NEW', 2)
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = 3 WHERE id = $1`,
        [t1.id]
      )
      // lê como "agendada" (ainda não começou) e só então a data passa
      const racing = Object.create(repo) as PromotionAdminTypeOrmRepository
      let first = true
      racing.findById = async (pid) => {
        const view = await repo.findById(pid)
        if (first) {
          first = false
          await ds.query(`UPDATE promotions SET starts_at = $2 WHERE id = $1`, [
            pid,
            at(-1)
          ])
        }
        return view
      }
      const useCase = new UpdatePromotionUseCase(
        racing,
        new CatalogTypeOrmQueryRepository(ds)
      )
      await expect(
        useCase.execute(
          id,
          { targets: [{ productModelId: model2Id, value: '10.00' }] } as never,
          NOW
        )
      ).rejects.toBeInstanceOf(ConflictException)
      const rows = await targetRows(id)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        id: t1.id,
        units_consumed: 3,
        unit_limit: 10
      })
      const [{ n }] = await ds.query(
        `SELECT COUNT(*)::int AS n FROM order_items WHERE promotion_target_id = $1`,
        [t1.id]
      )
      expect(n).toBe(1)
    })

    it('nunca apaga alvo com consumo ou pedido, nem recria na troca de tipo com pedido', async () => {
      const id = await create('Antes', at(5), at(30), [
        { productModelId: modelId, value: '50.00', unitLimit: 10 },
        { productModelId: model2Id, value: '40.00', unitLimit: 5 }
      ])
      const [t1, t2] = await targetRows(id)
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = 1 WHERE id = $1`,
        [t2.id]
      )
      await expect(
        repo.update(id, { targets: [write(t1)] }, NOW)
      ).rejects.toBeInstanceOf(ConflictException)
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = 0 WHERE id = $1`,
        [t2.id]
      )
      await item(t2.id, 'NEW', 1)
      await expect(
        repo.update(id, { targets: [write(t1)] }, NOW)
      ).rejects.toBeInstanceOf(ConflictException)
      await expect(
        repo.update(
          id,
          {
            kind: PromotionKind.PERCENT_OFF,
            targets: [
              { ...write(t1), value: '5', unitLimit: null },
              {
                ...write(t2),
                productModelId: model2Id,
                value: '5',
                unitLimit: null
              }
            ]
          },
          NOW
        )
      ).rejects.toBeInstanceOf(ConflictException)
      expect(await targetRows(id)).toHaveLength(2)
    })

    it('depois de começar: só o limite sobe; baixar, ganhar limite ou passar do atual é 409', async () => {
      const id = await create('Em curso', at(-3), at(30), [
        { productModelId: modelId, value: '50.00', unitLimit: 10 },
        { productModelId: model2Id, value: '40.00' }
      ])
      const before = await targetRows(id)
      const limited = before.find((t) => t.unit_limit === 10) as {
        id: string
      }
      const open = before.find((t) => t.unit_limit === null) as { id: string }
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = 4 WHERE id = $1`,
        [limited.id]
      )
      const both = (limit: number | null, openLimit: number | null = null) => [
        write(limited, { unitLimit: limit }),
        {
          ...write(open, { value: '40.00', unitLimit: openLimit }),
          productModelId: model2Id
        }
      ]
      await expect(repo.update(id, { targets: both(9) }, NOW)).rejects.toThrow(
        /só pode aumentar/
      )
      await expect(
        repo.update(id, { targets: both(10, 3) }, NOW)
      ).rejects.toThrow(/só pode aumentar/)
      await repo.update(id, { targets: both(25) }, NOW)
      const after = await targetRows(id)
      expect(after.find((t) => t.id === limited.id)).toMatchObject({
        unit_limit: 25,
        units_consumed: 4
      })
    })

    it('duas edições concorrentes (mesma leitura velha) não corrompem o limite', async () => {
      const id = await create('Concorrente', at(-3), at(30))
      const [t1] = await targetRows(id)
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = 4 WHERE id = $1`,
        [t1.id]
      )
      const results = await Promise.allSettled([
        repo.update(id, { targets: [write(t1, { unitLimit: 20 })] }, NOW),
        repo.update(id, { targets: [write(t1, { unitLimit: 15 })] }, NOW),
        repo.update(id, { targets: [write(t1, { unitLimit: 12 })] }, NOW)
      ])
      const [row] = await targetRows(id)
      // qualquer ordem: o limite final é o maior pedido e nunca baixa
      expect(row.unit_limit).toBe(20)
      expect(row.units_consumed).toBe(4)
      for (const r of results) {
        if (r.status === 'rejected') {
          expect(r.reason).toBeInstanceOf(ConflictException)
        }
      }
      // uma leitura velha que tenta baixar depois do aumento é recusada
      await expect(
        repo.update(id, { targets: [write(t1, { unitLimit: 15 })] }, NOW)
      ).rejects.toBeInstanceOf(ConflictException)
      expect((await targetRows(id))[0].unit_limit).toBe(20)
    })
  })

  describe('reservas acima do limite', () => {
    it('admin e vitrine: remaining em 0 (nunca negativo) e sem promoção na vitrine', async () => {
      const id = await create('Estourada', at(-1), at(30), [
        { productModelId: modelId, value: '50.00', unitLimit: 4 }
      ])
      const [t1] = (await repo.findById(id))?.targets ?? []
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = 3 WHERE id = $1`,
        [t1.id]
      )
      await item(t1.id, 'NEW', 5)
      await item(t1.id, 'CONTACTED', 4)
      const dto = await new GetPromotionUseCase(repo).execute(id, NOW)
      expect(dto.targets[0]).toMatchObject({
        consumed: 3,
        reserved: 9,
        remaining: 0
      })
      const pricing = new PricingService(
        new CatalogTypeOrmQueryRepository(ds),
        new PromotionTypeOrmRepository(ds),
        {} as never
      )
      const got = (
        await pricing.resolveForCatalog(
          [{ modelId, categoryId, basePrice: '100.00' }],
          NOW
        )
      ).get(modelId)
      expect(got).toMatchObject({
        promotionId: null,
        unitPrice: '100.00',
        remaining: null
      })
    })
  })

  it('end grava ended_at', async () => {
    const id = await create('A', at(-1), at(30))
    await repo.end(id, NOW)
    expect((await repo.findById(id))?.endedAt).toEqual(NOW)
  })

  it('encerrar tira a promoção da vitrine na hora (preço volta ao base)', async () => {
    const pricing = new PricingService(
      new CatalogTypeOrmQueryRepository(ds),
      new PromotionTypeOrmRepository(ds),
      {} as never
    )
    const id = await create('Vitrine', at(-1), at(30))
    const row = [{ modelId, categoryId, basePrice: '100.00' }]
    const before = (await pricing.resolveForCatalog(row, NOW)).get(modelId)
    expect(before).toMatchObject({ promotionId: id, unitPrice: '50.00' })
    await repo.end(id, NOW)
    const after = (await pricing.resolveForCatalog(row, NOW)).get(modelId)
    expect(after).toMatchObject({ promotionId: null, unitPrice: '100.00' })
  })

  it('findExistingCategoryIds devolve só as que existem', async () => {
    const ghost = randomUUID() as UUID
    expect(await repo.findExistingCategoryIds([categoryId, ghost])).toEqual([
      categoryId
    ])
    expect(await repo.findExistingCategoryIds([])).toEqual([])
  })

  describe('findPage', () => {
    let ids: Record<string, UUID>
    beforeEach(async () => {
      ids = {
        scheduled: await create('Futura 100%', at(5), at(30)),
        active: await create('Ativa', at(-5), at(30)),
        endedByDate: await create('Passada', at(-30), at(-1)),
        endedByHand: await create('Cancelada', at(-5), at(30)),
        exhausted: await create('Esgotada', at(-5), at(30), [
          { productModelId: modelId, value: '50.00', unitLimit: 2 },
          { productModelId: model2Id, value: '40.00', unitLimit: 1 }
        ]),
        partial: await create('Quase', at(-5), at(30), [
          { productModelId: modelId, value: '50.00', unitLimit: 2 },
          { productModelId: model2Id, value: '40.00', unitLimit: 1 }
        ]),
        unlimited: await create('Sem limite', at(-5), at(30), [
          { productModelId: modelId, value: '50.00', unitLimit: 2 },
          { categoryId, value: '10' }
        ])
      }
      await repo.end(ids.endedByHand, at(-1))
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = unit_limit WHERE promotion_id = $1`,
        [ids.exhausted]
      )
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = unit_limit WHERE promotion_id = $1 AND unit_limit = 2`,
        [ids.partial]
      )
      await ds.query(
        `UPDATE promotion_targets SET units_consumed = unit_limit WHERE promotion_id = $1 AND unit_limit = 2`,
        [ids.unlimited]
      )
    })

    const page = async (
      f: {
        status?: PromotionStatus
        q?: string
        page?: number
        limit?: number
      } = {}
    ) => repo.findPage({ page: 1, limit: 50, ...f }, NOW)
    const names = async (status?: PromotionStatus) =>
      (await page({ status })).items.map((i) => i.name).sort()

    it('sem filtro traz todas, com alvos, e total correto', async () => {
      const out = await page()
      expect(out.total).toBe(7)
      expect(out.items).toHaveLength(7)
      expect(
        out.items.find((i) => i.id === ids.exhausted)?.targets
      ).toHaveLength(2)
    })

    it('SCHEDULED, ACTIVE, ENDED e EXHAUSTED batem com o cálculo em código', async () => {
      expect(await names(PromotionStatus.SCHEDULED)).toEqual(['Futura 100%'])
      expect(await names(PromotionStatus.ENDED)).toEqual([
        'Cancelada',
        'Passada'
      ])
      expect(await names(PromotionStatus.EXHAUSTED)).toEqual(['Esgotada'])
      expect(await names(PromotionStatus.ACTIVE)).toEqual([
        'Ativa',
        'Quase',
        'Sem limite'
      ])
    })

    it('busca por nome sem diferenciar maiúsculas e sem tratar % como curinga', async () => {
      expect((await page({ q: 'ATIVA' })).items.map((i) => i.name)).toEqual([
        'Ativa'
      ])
      expect((await page({ q: '100%' })).items.map((i) => i.name)).toEqual([
        'Futura 100%'
      ])
      expect((await page({ q: '%' })).total).toBe(1)
      expect((await page({ q: '_' })).total).toBe(0)
    })

    it('combina status e q; pagina com total estável', async () => {
      expect(
        (await page({ status: PromotionStatus.ACTIVE, q: 'quase' })).items
      ).toHaveLength(1)
      const p1 = await page({ limit: 3, page: 1 })
      const p2 = await page({ limit: 3, page: 2 })
      const p3 = await page({ limit: 3, page: 3 })
      expect([p1.items.length, p2.items.length, p3.items.length]).toEqual([
        3, 3, 1
      ])
      expect(p1.total).toBe(7)
      const all = [...p1.items, ...p2.items, ...p3.items].map((i) => i.id)
      expect(new Set(all).size).toBe(7)
    })
  })
})
