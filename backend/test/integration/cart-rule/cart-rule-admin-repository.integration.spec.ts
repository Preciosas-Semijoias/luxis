import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import {
  BadRequestException,
  ConflictException,
  NotFoundException
} from '@nestjs/common'
import type { DataSource } from 'typeorm'
import { UpdateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/update-cart-rule.use-case'
import { CartRuleStatus } from '@/modules/cart-rule/domain/cart-rule-status'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'
import type {
  CartRulePatch,
  CartRuleWrite
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { computeCartRuleStatus } from '@/modules/cart-rule/domain/services/cart-rule-status'
import { CartRuleAdminTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule-admin.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Repositório administrativo de regras contra Postgres REAL (status em SQL,
 * reservas, edição sob FOR UPDATE e corridas):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 cart-rule-admin-repository
 */
const d = pgEnabled ? describe : describe.skip

d('CartRuleAdminTypeOrmRepository (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: CartRuleAdminTypeOrmRepository
  const userId = randomUUID() as UUID
  const customerId = randomUUID() as UUID
  const customer2Id = randomUUID() as UUID
  const categoryId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const NOW = new Date('2026-12-06T12:00:00Z')
  const H = 3_600_000
  const at = (h: number) => new Date(NOW.getTime() + h * H)

  const write = (over: Partial<CartRuleWrite> = {}): CartRuleWrite => ({
    name: 'Regra',
    kind: CartRuleKind.ORDER_DISCOUNT,
    code: null,
    startsAt: at(-1),
    endsAt: at(48),
    scope: { models: [], categories: [], all: true },
    excludePromoted: false,
    stackable: true,
    priority: 100,
    maxUses: null,
    perCustomerUses: null,
    firstPurchaseOnly: false,
    minOrderTotal: null,
    minItems: null,
    params: { discountKind: 'PERCENT', value: '10.00' },
    customerIds: [],
    ...over
  })
  const create = (over: Partial<CartRuleWrite> = {}) =>
    repo.create({ ...write(over), createdBy: userId })
  const order = async (status: string) => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, items_key, assigned_by, status)
       VALUES ($1,$2,$3,$4,'FALLBACK_ADMIN',$5)`,
      [
        id,
        id.slice(0, 6).toUpperCase(),
        customerId,
        id.replace(/-/g, ''),
        status
      ]
    )
    return id
  }
  const applied = (orderId: string, ruleId: string) =>
    ds.query(
      `INSERT INTO order_applied_rules (id, order_id, rule_id, code, name, total_discount)
       VALUES ($1,$2,$3,NULL,'R',10)`,
      [randomUUID(), orderId, ruleId]
    )
  const row = async (id: UUID) =>
    (
      (await ds.query(
        `SELECT name, code, starts_at, ends_at, ended_at, max_uses, uses_consumed,
                per_customer_uses, priority, kind, params FROM cart_rules WHERE id = $1`,
        [id]
      )) as Record<string, any>[]
    )[0]
  const upd = (id: UUID, patch: CartRulePatch, now = NOW) =>
    repo.update(id, patch, now)

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    repo = new CartRuleAdminTypeOrmRepository(ds)
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cli','11912345678'), ($2,'Out','11912345679')`,
      [customerId, customer2Id]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1,'Anel Lua',$2,100,'foto','anel-lua')`,
      [modelId, categoryId]
    )
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM order_applied_rules`)
    await ds.query(`DELETE FROM orders`)
    await ds.query(`DELETE FROM cart_rules`)
  })

  it('create + findById: campos, clientes exclusivas, consumido e reservado', async () => {
    const id = await create({
      name: 'Cupom',
      code: 'CUPOM10',
      kind: CartRuleKind.ORDER_DISCOUNT,
      maxUses: 10,
      perCustomerUses: 2,
      minOrderTotal: '300.00',
      minItems: 3,
      scope: { models: [modelId], categories: [categoryId], all: false },
      customerIds: [customerId, customer2Id]
    })
    await applied(await order('NEW'), id)
    await applied(await order('CONTACTED'), id)
    await applied(await order('CONFIRMED'), id)
    const v = await repo.findById(id)
    expect(v).toMatchObject({
      id,
      name: 'Cupom',
      code: 'CUPOM10',
      kind: CartRuleKind.ORDER_DISCOUNT,
      endedAt: null,
      maxUses: 10,
      usesConsumed: 0,
      perCustomerUses: 2,
      minOrderTotal: '300.00',
      minItems: 3,
      reserved: 2,
      createdBy: userId,
      scope: { models: [modelId], categories: [categoryId], all: false },
      params: { discountKind: 'PERCENT', value: '10.00' }
    })
    expect([...(v?.customerIds ?? [])].sort()).toEqual(
      [customerId, customer2Id].sort()
    )
    expect(v?.startsAt).toEqual(at(-1))
    expect(await repo.findById(randomUUID() as UUID)).toBeNull()
  })

  it('código duplicado (já normalizado pelo caso de uso): 409 (criar e editar); o banco recusa código fora do padrão', async () => {
    await create({ code: 'BLACK10' })
    await expect(create({ code: ' black10' })).rejects.toThrow()
    await expect(create({ code: 'BLACK10' })).rejects.toBeInstanceOf(
      ConflictException
    )
    const other = await create({ startsAt: at(5) })
    await expect(upd(other, { code: 'BLACK10' })).rejects.toBeInstanceOf(
      ConflictException
    )
    expect((await row(other)).code).toBeNull()
  })

  it('status em SQL bate com computeCartRuleStatus em todos os estados, e filtra', async () => {
    const mk = {
      scheduled: await create({ name: 'a', startsAt: at(1), endsAt: at(10) }),
      active: await create({ name: 'b' }),
      exhausted: await create({ name: 'c', maxUses: 3 }),
      byTime: await create({ name: 'd', startsAt: at(-10), endsAt: at(-1) }),
      byHand: await create({ name: 'e' }),
      perCustomer: await create({ name: 'f', perCustomerUses: 1 }),
      edgeStart: await create({ name: 'g', startsAt: NOW, endsAt: at(5) }),
      edgeEnd: await create({ name: 'h', startsAt: at(-5), endsAt: NOW })
    }
    await ds.query(`UPDATE cart_rules SET uses_consumed = 3 WHERE id = $1`, [
      mk.exhausted
    ])
    await repo.end(mk.byHand, NOW)
    const want: Record<string, CartRuleStatus> = {
      scheduled: CartRuleStatus.SCHEDULED,
      active: CartRuleStatus.ACTIVE,
      exhausted: CartRuleStatus.EXHAUSTED,
      byTime: CartRuleStatus.ENDED,
      byHand: CartRuleStatus.ENDED,
      perCustomer: CartRuleStatus.ACTIVE,
      edgeStart: CartRuleStatus.ACTIVE,
      edgeEnd: CartRuleStatus.ENDED
    }
    for (const [k, id] of Object.entries(mk)) {
      const v = await repo.findById(id)
      expect([k, computeCartRuleStatus(v as never, NOW)]).toEqual([k, want[k]])
      const page = await repo.findPage(
        { status: want[k], page: 1, limit: 50 },
        NOW
      )
      expect([k, page.items.some((i) => i.id === id)]).toEqual([k, true])
    }
    for (const status of Object.values(CartRuleStatus)) {
      const page = await repo.findPage({ status, page: 1, limit: 50 }, NOW)
      const expected = Object.entries(want).filter(
        ([, s]) => s === status
      ).length
      expect([status, page.total, page.items.length]).toEqual([
        status,
        expected,
        expected
      ])
    }
  })

  it('página: filtros kind e q (nome ou código, curingas escapados), paginação e ordem', async () => {
    await create({ name: 'Black Friday', code: 'BF2026', startsAt: at(-3) })
    await create({
      name: 'Leve 3',
      kind: CartRuleKind.BUY_X_GET_Y,
      params: { buy: 2, get: 1, percentOff: '100.00' },
      startsAt: at(-2)
    })
    await create({ name: '100% off', code: 'ZERO_X', startsAt: at(-1) })
    const q = async (f: object) =>
      (
        await repo.findPage({ page: 1, limit: 10, ...f } as never, NOW)
      ).items.map((i) => i.name)
    expect(await q({})).toEqual(['100% off', 'Leve 3', 'Black Friday'])
    expect(await q({ kind: CartRuleKind.BUY_X_GET_Y })).toEqual(['Leve 3'])
    expect(await q({ q: 'black' })).toEqual(['Black Friday'])
    expect(await q({ q: 'bf20' })).toEqual(['Black Friday'])
    expect(await q({ q: 'zero_' })).toEqual(['100% off'])
    expect(await q({ q: '%' })).toEqual(['100% off'])
    expect(await q({ q: '_' })).toEqual(['100% off'])
    expect(await q({ q: 'xyz' })).toEqual([])
    const p2 = await repo.findPage({ page: 2, limit: 2 }, NOW)
    expect(p2.total).toBe(3)
    expect(p2.items.map((i) => i.name)).toEqual(['Black Friday'])
  })

  it('página sem N+1: o número de consultas não cresce com as regras', async () => {
    const count = async (n: number) => {
      await ds.query(`DELETE FROM order_applied_rules`)
      await ds.query(`DELETE FROM orders`)
      await ds.query(`DELETE FROM cart_rules`)
      for (let i = 0; i < n; i++) {
        const id = await create({
          name: `R${i}`,
          customerIds: [customerId],
          maxUses: 5
        })
        await applied(await order('NEW'), id)
      }
      let calls = 0
      const orig = ds.query.bind(ds)
      ;(ds as any).query = (...a: unknown[]) => {
        calls++
        return (orig as any)(...a)
      }
      try {
        const page = await repo.findPage({ page: 1, limit: 50 }, NOW)
        expect(page.items).toHaveLength(n)
        expect(
          page.items.every(
            (i) => i.reserved === 1 && i.customerIds.length === 1
          )
        ).toBe(true)
      } finally {
        ;(ds as any).query = orig
      }
      return calls
    }
    const few = await count(2)
    const many = await count(12)
    expect(many).toBe(few)
  })

  it('end: um UPDATE condicional (404, 409 se já encerrada à mão ou pelo prazo)', async () => {
    const id = await create()
    await repo.end(id, NOW)
    expect((await row(id)).ended_at).toEqual(NOW)
    await expect(repo.end(id, at(1))).rejects.toBeInstanceOf(ConflictException)
    expect((await row(id)).ended_at).toEqual(NOW)
    const old = await create({ startsAt: at(-10), endsAt: at(-1) })
    await expect(repo.end(old, NOW)).rejects.toBeInstanceOf(ConflictException)
    await expect(repo.end(randomUUID() as UUID, NOW)).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  describe('update sob FOR UPDATE', () => {
    it('antes de começar: troca tudo (tipo + params + código + escopo + clientes)', async () => {
      const id = await create({
        startsAt: at(5),
        endsAt: at(30),
        customerIds: [customerId]
      })
      await upd(id, {
        name: 'Nova',
        kind: CartRuleKind.BUY_X_GET_Y,
        validatedKind: CartRuleKind.BUY_X_GET_Y,
        params: { buy: 2, get: 1, percentOff: '50.00' },
        code: 'NOVA',
        startsAt: at(6),
        endsAt: at(40),
        scope: { models: [modelId], categories: [], all: false },
        priority: 3,
        maxUses: 7,
        customerIds: [customer2Id]
      })
      const r = await row(id)
      expect(r).toMatchObject({
        name: 'Nova',
        code: 'NOVA',
        priority: 3,
        max_uses: 7,
        kind: 'BUY_X_GET_Y'
      })
      expect(r.params).toEqual({ buy: 2, get: 1, percentOff: '50.00' })
      const v = await repo.findById(id)
      expect(v?.customerIds).toEqual([customer2Id])
      expect(v?.scope).toEqual({
        models: [modelId],
        categories: [],
        all: false
      })
      expect(v?.startsAt).toEqual(at(6))
    })

    it('patch vazio de campos não mexe; max_uses omitido mantém; null remove o limite', async () => {
      const id = await create({ startsAt: at(5), maxUses: 9 })
      await upd(id, { name: 'só nome' })
      expect(await row(id)).toMatchObject({ name: 'só nome', max_uses: 9 })
      await upd(id, { maxUses: null })
      expect((await row(id)).max_uses).toBeNull()
    })

    it('400 se o fim não fica depois do início (efetivo, sob o lock)', async () => {
      const id = await create({ startsAt: at(5), endsAt: at(30) })
      await expect(upd(id, { endsAt: at(5) })).rejects.toBeInstanceOf(
        BadRequestException
      )
      await expect(upd(id, { startsAt: at(31) })).rejects.toBeInstanceOf(
        BadRequestException
      )
      expect((await row(id)).ends_at).toEqual(at(30))
    })

    it('limite abaixo do consumido: 409 (nunca estoura o CHECK com 500)', async () => {
      const id = await create({ startsAt: at(-1), maxUses: 10 })
      await ds.query(`UPDATE cart_rules SET uses_consumed = 6 WHERE id = $1`, [
        id
      ])
      await expect(upd(id, { maxUses: 5 })).rejects.toBeInstanceOf(
        ConflictException
      )
      const sched = await create({ startsAt: at(5), maxUses: 10 })
      await ds.query(`UPDATE cart_rules SET uses_consumed = 6 WHERE id = $1`, [
        sched
      ])
      await expect(upd(sched, { maxUses: 5 })).rejects.toBeInstanceOf(
        ConflictException
      )
      await upd(sched, { maxUses: 6 })
      expect((await row(sched)).max_uses).toBe(6)
    })

    it('depois de começar: só nome, fim e aumento dos limites; o resto 409', async () => {
      const id = await create({
        code: 'ABC',
        maxUses: 10,
        perCustomerUses: 2,
        customerIds: [customerId]
      })
      await upd(id, {
        name: 'N',
        endsAt: at(100),
        maxUses: 20,
        perCustomerUses: 3
      })
      expect(await row(id)).toMatchObject({
        name: 'N',
        max_uses: 20,
        per_customer_uses: 3
      })
      expect((await row(id)).ends_at).toEqual(at(100))
      await upd(id, { maxUses: null, perCustomerUses: null })
      expect(await row(id)).toMatchObject({
        max_uses: null,
        per_customer_uses: null
      })

      const bad: CartRulePatch[] = [
        { startsAt: at(-3) },
        { kind: CartRuleKind.BUNDLE },
        { code: 'OUTRO' },
        { code: null },
        { scope: { models: [modelId], categories: [], all: false } },
        { params: { discountKind: 'PERCENT', value: '20.00' } },
        { priority: 1 },
        { stackable: false },
        { excludePromoted: true },
        { firstPurchaseOnly: true },
        { minOrderTotal: '10.00' },
        { minItems: 2 },
        { customerIds: [customer2Id] }
      ]
      for (const b of bad) {
        await expect(upd(id, b)).rejects.toBeInstanceOf(ConflictException)
      }
      const r = await row(id)
      expect(r).toMatchObject({
        code: 'ABC',
        priority: 100,
        kind: 'ORDER_DISCOUNT'
      })
    })

    it('depois de começar: reenviar o mesmo valor estrutural é aceito; baixar/ganhar limite é 409', async () => {
      const id = await create({
        code: 'ABC',
        maxUses: 10,
        perCustomerUses: 2,
        customerIds: [customerId]
      })
      await upd(id, {
        name: 'Z',
        startsAt: at(-1),
        code: 'abc'.toUpperCase(),
        scope: { models: [], categories: [], all: true },
        params: { discountKind: 'PERCENT', value: '10.00' },
        validatedKind: CartRuleKind.ORDER_DISCOUNT,
        customerIds: [customerId],
        priority: 100
      })
      expect((await row(id)).name).toBe('Z')
      await expect(upd(id, { maxUses: 9 })).rejects.toBeInstanceOf(
        ConflictException
      )
      await expect(upd(id, { perCustomerUses: 1 })).rejects.toBeInstanceOf(
        ConflictException
      )
      const free = await create({})
      await expect(upd(free, { maxUses: 5 })).rejects.toBeInstanceOf(
        ConflictException
      )
      await expect(upd(free, { perCustomerUses: 5 })).rejects.toBeInstanceOf(
        ConflictException
      )
    })

    it('encerrada à mão: só o nome (409 no resto, inclusive o fim)', async () => {
      const id = await create({ maxUses: 5 })
      await repo.end(id, NOW)
      await upd(id, { name: 'Arquivada' })
      expect((await row(id)).name).toBe('Arquivada')
      for (const p of [
        { endsAt: at(90) },
        { maxUses: 9 },
        { perCustomerUses: 9 },
        { priority: 1 },
        { name: 'a', endsAt: at(90) }
      ])
        await expect(upd(id, p)).rejects.toBeInstanceOf(ConflictException)
      expect((await row(id)).name).toBe('Arquivada')
    })

    it('prazo vencido sem encerramento à mão: estender o fim é permitido', async () => {
      const id = await create({ startsAt: at(-48), endsAt: at(-1) })
      await upd(id, { endsAt: at(24) })
      expect((await row(id)).ends_at).toEqual(at(24))
      expect(
        computeCartRuleStatus((await repo.findById(id)) as never, NOW)
      ).toBe(CartRuleStatus.ACTIVE)
    })

    it('inexistente: 404', async () => {
      await expect(
        upd(randomUUID() as UUID, { name: 'x' })
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('params validados contra outro tipo (tipo mudou entre a leitura e a gravação): 409', async () => {
      const id = await create({
        startsAt: at(5),
        kind: CartRuleKind.BUY_X_GET_Y,
        params: { buy: 2, get: 1, percentOff: '100.00' }
      })
      await expect(
        upd(id, {
          params: { discountKind: 'PERCENT', value: '10.00' },
          validatedKind: CartRuleKind.ORDER_DISCOUNT
        })
      ).rejects.toBeInstanceOf(ConflictException)
      expect((await row(id)).params).toEqual({
        buy: 2,
        get: 1,
        percentOff: '100.00'
      })
    })
  })

  describe('corridas de edição', () => {
    it('a regra começa entre a validação e a gravação: o patch estrutural vira 409 e nada é gravado', async () => {
      const id = await create({ startsAt: at(5), endsAt: at(30), code: 'RACE' })
      // O caso de uso lê (regra agendada) e valida; antes da gravação a regra "começa".
      const racing = new Proxy(repo, {
        get(target, prop, recv) {
          if (prop === 'update')
            return async (...a: Parameters<typeof repo.update>) => {
              await ds.query(
                `UPDATE cart_rules SET starts_at = $2 WHERE id = $1`,
                [id, at(-1)]
              )
              return target.update(...a)
            }
          return Reflect.get(target, prop, recv)
        }
      }) as CartRuleAdminTypeOrmRepository
      const uc = new UpdateCartRuleUseCase(racing, {
        findPricesByModelIds: async () => []
      } as never)
      await expect(
        uc.execute(id, { code: 'MUDOU', priority: 1, name: 'x' } as never, NOW)
      ).rejects.toBeInstanceOf(ConflictException)
      expect(await row(id)).toMatchObject({
        code: 'RACE',
        priority: 100,
        name: 'Regra'
      })
    })

    it('a regra é encerrada entre a validação e a gravação: só o nome passa', async () => {
      const id = await create({ startsAt: at(-1), maxUses: 5 })
      const racing = new Proxy(repo, {
        get(target, prop, recv) {
          if (prop === 'update')
            return async (...a: Parameters<typeof repo.update>) => {
              await ds.query(
                `UPDATE cart_rules SET ended_at = $2 WHERE id = $1`,
                [id, NOW]
              )
              return target.update(...a)
            }
          return Reflect.get(target, prop, recv)
        }
      }) as CartRuleAdminTypeOrmRepository
      const uc = new UpdateCartRuleUseCase(racing, {
        findPricesByModelIds: async () => []
      } as never)
      await expect(
        uc.execute(id, { maxUses: 50 } as never, NOW)
      ).rejects.toBeInstanceOf(ConflictException)
      expect((await row(id)).max_uses).toBe(5)
    })

    it('consumo cresce entre a validação e a gravação: baixar o limite vira 409', async () => {
      const id = await create({ startsAt: at(5), maxUses: 10 })
      const racing = new Proxy(repo, {
        get(target, prop, recv) {
          if (prop === 'update')
            return async (...a: Parameters<typeof repo.update>) => {
              await ds.query(
                `UPDATE cart_rules SET uses_consumed = 8 WHERE id = $1`,
                [id]
              )
              return target.update(...a)
            }
          return Reflect.get(target, prop, recv)
        }
      }) as CartRuleAdminTypeOrmRepository
      const uc = new UpdateCartRuleUseCase(racing, {
        findPricesByModelIds: async () => []
      } as never)
      await expect(
        uc.execute(id, { maxUses: 5 } as never, NOW)
      ).rejects.toBeInstanceOf(ConflictException)
      expect((await row(id)).max_uses).toBe(10)
    })

    it('params do combo e escopo editados ao mesmo tempo: o estado final é revalidado (nunca combo fora do escopo)', async () => {
      const model2 = randomUUID() as UUID
      await ds.query(
        `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
         VALUES ($1,'Brinco Sol',$2,100,'foto',$3)`,
        [model2, categoryId, `brinco-${model2}`]
      )
      const catalog = {
        findPricesByModelIds: async (ids: UUID[]) =>
          (await ds.query(
            `SELECT id AS "modelId", suggested_price::text AS "suggestedPrice",
                    category_id AS "categoryId"
               FROM product_models WHERE id = ANY($1)`,
            [ids]
          )) as never
      }
      for (let i = 0; i < 4; i++) {
        const id = await create({
          kind: CartRuleKind.BUNDLE,
          startsAt: at(5),
          endsAt: at(50),
          scope: { models: [modelId, model2], categories: [], all: false },
          params: {
            items: [{ productModelId: modelId, quantity: 2 }],
            bundlePrice: '150.00'
          }
        })
        // as duas leituras do caso de uso acontecem antes de qualquer gravação
        let arrived = 0
        let release!: () => void
        const barrier = new Promise<void>((r) => {
          release = r
        })
        const racing = new Proxy(repo, {
          get(target, prop, recv) {
            if (prop === 'update')
              return async (...a: Parameters<typeof repo.update>) => {
                if (++arrived === 2) release()
                await barrier
                return target.update(...a)
              }
            return Reflect.get(target, prop, recv)
          }
        }) as CartRuleAdminTypeOrmRepository
        const uc = new UpdateCartRuleUseCase(racing, catalog as never)
        const res = await Promise.allSettled([
          uc.execute(
            id,
            {
              params: {
                items: [
                  { productModelId: modelId, quantity: 1 },
                  { productModelId: model2, quantity: 1 }
                ],
                bundlePrice: '150.00'
              }
            } as never,
            NOW
          ),
          uc.execute(
            id,
            {
              scope: { models: [modelId], categories: [], all: false }
            } as never,
            NOW
          )
        ])
        const ok = res.filter((r) => r.status === 'fulfilled')
        const failed = res.filter(
          (r) => r.status === 'rejected'
        ) as PromiseRejectedResult[]
        expect(ok).toHaveLength(1)
        expect(failed).toHaveLength(1)
        expect(failed[0].reason).toBeInstanceOf(BadRequestException)
        expect(String(failed[0].reason.message)).toMatch(
          /escopo da regra precisa cobrir/
        )
        const [r] = (await ds.query(
          `SELECT scope, params FROM cart_rules WHERE id = $1`,
          [id]
        )) as { scope: any; params: any }[]
        const covered = (r.params.items as { productModelId: string }[]).every(
          (it) => r.scope.models.includes(it.productModelId)
        )
        expect(covered).toBe(true)
        await ds.query(`DELETE FROM cart_rules WHERE id = $1`, [id])
      }
    })

    it('dois aumentos concorrentes do limite: o maior sempre vence, o menor nunca sobrescreve', async () => {
      for (let i = 0; i < 5; i++) {
        const id = await create({ maxUses: 10 })
        const res = await Promise.allSettled([
          upd(id, { maxUses: 100 }),
          upd(id, { maxUses: 50 })
        ])
        expect((await row(id)).max_uses).toBe(100)
        const failed = res.filter(
          (r) => r.status === 'rejected'
        ) as PromiseRejectedResult[]
        expect(failed.length).toBeLessThanOrEqual(1)
        for (const f of failed)
          expect(f.reason).toBeInstanceOf(ConflictException)
        await ds.query(`DELETE FROM cart_rules WHERE id = $1`, [id])
      }
    })

    it('duas edições concorrentes de campos diferentes se aplicam as duas (sem perder atualização)', async () => {
      const id = await create({ maxUses: 10 })
      await Promise.all([
        upd(id, { name: 'Outro nome' }),
        upd(id, { endsAt: at(200), perCustomerUses: null })
      ])
      expect(await row(id)).toMatchObject({ name: 'Outro nome', max_uses: 10 })
      expect((await row(id)).ends_at).toEqual(at(200))
    })

    it('encerrar e editar o fim ao mesmo tempo: nunca a regra volta a valer depois de encerrada', async () => {
      for (let i = 0; i < 5; i++) {
        const id = await create({})
        const [e, u] = await Promise.allSettled([
          repo.end(id, NOW),
          upd(id, { endsAt: at(500) })
        ])
        expect(e.status).toBe('fulfilled')
        const r = await row(id)
        expect(r.ended_at).toEqual(NOW)
        if (u.status === 'rejected')
          expect((u as PromiseRejectedResult).reason).toBeInstanceOf(
            ConflictException
          )
        await ds.query(`DELETE FROM cart_rules WHERE id = $1`, [id])
      }
    })

    it('dois encerramentos concorrentes: um vence, o outro 409', async () => {
      const id = await create({})
      const res = await Promise.allSettled([
        repo.end(id, NOW),
        repo.end(id, at(1))
      ])
      expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const bad = res.find(
        (r) => r.status === 'rejected'
      ) as PromiseRejectedResult
      expect(bad.reason).toBeInstanceOf(ConflictException)
    })

    it('dois códigos iguais criados ao mesmo tempo: um 201, o outro 409', async () => {
      const res = await Promise.allSettled([
        create({ code: 'DUELO' }),
        create({ code: 'DUELO' })
      ])
      expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const bad = res.find(
        (r) => r.status === 'rejected'
      ) as PromiseRejectedResult
      expect(bad.reason).toBeInstanceOf(ConflictException)
    })
  })

  it('findExistingCategoryIds / findExistingCustomerIds', async () => {
    expect(
      await repo.findExistingCategoryIds([categoryId, randomUUID() as UUID])
    ).toEqual([categoryId])
    expect(
      await repo.findExistingCustomerIds([customerId, randomUUID() as UUID])
    ).toEqual([customerId])
    expect(await repo.findExistingCustomerIds([])).toEqual([])
  })
})
