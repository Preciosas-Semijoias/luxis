import { randomUUID, type UUID } from 'crypto'
import {
  BadRequestException,
  ConflictException,
  NotFoundException
} from '@nestjs/common'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'
import { CreateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/create-cart-rule.use-case'
import { DuplicateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/duplicate-cart-rule.use-case'
import { EndCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/end-cart-rule.use-case'
import { GetCartRulePageUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule-page.use-case'
import { GetCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule.use-case'
import { UpdateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/update-cart-rule.use-case'
import {
  ADMIN,
  at,
  CATEGORY,
  FakeCartRuleAdminRepo,
  makeCatalog,
  makeView,
  MODEL,
  MODEL_2,
  NOW
} from './cart-rule-admin-fakes'

const make = () => {
  const repo = new FakeCartRuleAdminRepo()
  const catalog = makeCatalog()
  return {
    repo,
    create: new CreateCartRuleUseCase(repo, catalog),
    update: new UpdateCartRuleUseCase(repo, catalog),
    end: new EndCartRuleUseCase(repo),
    duplicate: new DuplicateCartRuleUseCase(repo),
    page: new GetCartRulePageUseCase(repo),
    get: new GetCartRuleUseCase(repo)
  }
}
const dto = (o: object) => o as never

describe('CreateCartRuleUseCase', () => {
  it('grava normalizado e devolve o DTO com status e uso', async () => {
    const { create, repo } = make()
    const out = await create.execute(
      ADMIN,
      dto({
        name: '  Black  ',
        kind: CartRuleKind.ORDER_DISCOUNT,
        code: ' black10 ',
        startsAt: at(1),
        endsAt: at(48),
        scope: { all: true },
        maxUses: 300,
        params: { discountKind: 'PERCENT', value: '10' }
      }),
      NOW
    )
    expect(out).toMatchObject({
      name: 'Black',
      code: 'BLACK10',
      status: 'SCHEDULED',
      usage: { consumed: 0, reserved: 0, remaining: 300, perCustomer: 1 }
    })
    expect(repo.rows.size).toBe(1)
    expect([...repo.rows.values()][0].createdBy).toBe(ADMIN.id)
  })

  it('fim no passado (ou agora) é 400 na criação; nada é gravado', async () => {
    const { create, repo } = make()
    for (const endsAt of [at(-1), NOW])
      await expect(
        create.execute(
          ADMIN,
          dto({
            name: 'x',
            kind: 'ORDER_DISCOUNT',
            startsAt: at(-5),
            endsAt,
            scope: { all: true },
            params: { discountKind: 'PERCENT', value: '10' }
          }),
          NOW
        )
      ).rejects.toThrow('A data de fim precisa estar no futuro.')
    expect(repo.rows.size).toBe(0)
  })

  it('validação falha antes de gravar', async () => {
    const { create, repo } = make()
    await expect(
      create.execute(
        ADMIN,
        dto({
          name: 'x',
          kind: 'ORDER_DISCOUNT',
          startsAt: at(5),
          endsAt: at(1),
          scope: { all: true },
          params: { discountKind: 'PERCENT', value: '10' }
        }),
        NOW
      )
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(repo.rows.size).toBe(0)
  })
})

describe('UpdateCartRuleUseCase: antes de começar', () => {
  it('troca tudo; só os campos enviados vão no patch; omitir max_uses mantém o limite', async () => {
    const { update, repo } = make()
    const v = repo.seed(
      makeView({ startsAt: at(5), endsAt: at(30), maxUses: 50, code: 'ABC' })
    )
    const out = await update.execute(
      v.id,
      dto({ name: ' Novo ', code: 'xyz', endsAt: at(40), priority: 7 }),
      NOW
    )
    expect(repo.lastPatch).toEqual({
      name: 'Novo',
      code: 'XYZ',
      endsAt: at(40),
      priority: 7
    })
    expect(repo.lastPatch).not.toHaveProperty('maxUses')
    expect(out).toMatchObject({
      name: 'Novo',
      code: 'XYZ',
      usage: { remaining: 50 }
    })
  })

  it('max_uses null explícito remove o limite', async () => {
    const { update, repo } = make()
    const v = repo.seed(makeView({ startsAt: at(5), maxUses: 50 }))
    await update.execute(v.id, dto({ maxUses: null }), NOW)
    expect(repo.lastPatch).toEqual({ maxUses: null })
  })

  it('troca de tipo valida os params novos e manda o tipo validado', async () => {
    const { update, repo } = make()
    const v = repo.seed(makeView({ startsAt: at(5) }))
    await expect(
      update.execute(v.id, dto({ kind: 'BUY_X_GET_Y' }), NOW)
    ).rejects.toBeInstanceOf(BadRequestException) // params antigos não servem
    await update.execute(
      v.id,
      dto({ kind: 'BUY_X_GET_Y', params: { buy: 2, get: 1 } }),
      NOW
    )
    expect(repo.lastPatch).toMatchObject({
      kind: 'BUY_X_GET_Y',
      params: { buy: 2, get: 1, percentOff: '100.00' },
      validatedKind: 'BUY_X_GET_Y'
    })
  })

  it('params sem o tipo valida contra o tipo gravado', async () => {
    const { update, repo } = make()
    const v = repo.seed(makeView({ startsAt: at(5) }))
    await expect(
      update.execute(v.id, dto({ params: { buy: 2, get: 1 } }), NOW)
    ).rejects.toBeInstanceOf(BadRequestException)
    await update.execute(
      v.id,
      dto({ params: { discountKind: 'AMOUNT', value: '25' } }),
      NOW
    )
    // sem `kind` no patch (não sobrescreve troca concorrente de tipo): só o tipo validado
    expect(repo.lastPatch).not.toHaveProperty('kind')
    expect(repo.lastPatch).toMatchObject({
      validatedKind: CartRuleKind.ORDER_DISCOUNT,
      params: { discountKind: 'AMOUNT', value: '25.00' }
    })
  })

  it('fim antes do início existente: 400', async () => {
    const { update, repo } = make()
    const v = repo.seed(makeView({ startsAt: at(5), endsAt: at(30) }))
    await expect(
      update.execute(v.id, dto({ endsAt: at(2) }), NOW)
    ).rejects.toThrow(/término.*depois.*início/i)
  })

  it('regra inexistente: 404', async () => {
    const { update } = make()
    await expect(
      update.execute(randomUUID() as UUID, dto({ name: 'x' }), NOW)
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})

describe('UpdateCartRuleUseCase: depois de começar', () => {
  const started = (over = {}) =>
    makeView({
      startsAt: at(-2),
      endsAt: at(24),
      maxUses: 10,
      usesConsumed: 4,
      perCustomerUses: 1,
      code: 'ABC',
      ...over
    })

  it('aceita nome, fim, aumento de max_uses e de per_customer_uses', async () => {
    const { update, repo } = make()
    const v = repo.seed(started())
    await update.execute(
      v.id,
      dto({ name: 'N', endsAt: at(72), maxUses: 20, perCustomerUses: 3 }),
      NOW
    )
    expect(repo.lastPatch).toEqual({
      name: 'N',
      endsAt: at(72),
      maxUses: 20,
      perCustomerUses: 3
    })
  })

  it('remover o limite é aumento; manter igual é aceito', async () => {
    const { update, repo } = make()
    const v = repo.seed(started())
    await update.execute(v.id, dto({ maxUses: null, perCustomerUses: 1 }), NOW)
    expect(repo.lastPatch).toEqual({ maxUses: null, perCustomerUses: 1 })
  })

  it('recusa diminuir, ganhar limite onde não havia e ficar abaixo do consumido', async () => {
    const { update, repo } = make()
    const v = repo.seed(started())
    await expect(
      update.execute(v.id, dto({ maxUses: 9 }), NOW)
    ).rejects.toThrow(/só pode aumentar/i)
    await expect(
      update.execute(v.id, dto({ perCustomerUses: 0 }), NOW)
    ).rejects.toBeInstanceOf(BadRequestException)
    const free = repo.seed(started({ maxUses: null, perCustomerUses: null }))
    await expect(
      update.execute(free.id, dto({ maxUses: 100 }), NOW)
    ).rejects.toThrow(/só pode aumentar/i)
    await expect(
      update.execute(free.id, dto({ perCustomerUses: 2 }), NOW)
    ).rejects.toThrow(/só pode aumentar/i)
  })

  it('recusa mexer no que só vale antes (início, tipo, código, escopo, params...)', async () => {
    const { update, repo } = make()
    const v = repo.seed(started())
    const bad: object[] = [
      { startsAt: at(-3) },
      { kind: 'BUY_X_GET_Y', params: { buy: 2, get: 1 } },
      { code: 'OUTRO' },
      { code: null },
      { scope: { categories: [CATEGORY] } },
      { params: { discountKind: 'PERCENT', value: '20' } },
      { priority: 1 },
      { stackable: false },
      { excludePromoted: true },
      { firstPurchaseOnly: true },
      { minOrderTotal: '10' },
      { minItems: 2 },
      { customerIds: [MODEL] }
    ]
    for (const b of bad) {
      await expect(update.execute(v.id, dto(b), NOW)).rejects.toThrow(
        /já começou/i
      )
    }
    expect(repo.lastPatch).toBeUndefined()
  })

  it('reenviar os mesmos valores estruturais é aceito (formulário completo)', async () => {
    const { update, repo } = make()
    const v = repo.seed(started())
    await update.execute(
      v.id,
      dto({
        name: 'Só o nome',
        startsAt: v.startsAt,
        kind: CartRuleKind.ORDER_DISCOUNT,
        code: 'abc',
        scope: { all: true },
        params: { discountKind: 'PERCENT', value: '10' },
        priority: 100,
        stackable: true
      }),
      NOW
    )
    expect(repo.lastPatch).toEqual({ name: 'Só o nome' })
  })

  it('fim nunca antes do início', async () => {
    const { update, repo } = make()
    const v = repo.seed(started())
    await expect(
      update.execute(v.id, dto({ endsAt: at(-2) }), NOW)
    ).rejects.toThrow(/término.*depois.*início/i)
  })

  it('prazo vencido sem encerramento à mão: estender o fim é permitido', async () => {
    const { update, repo } = make()
    const v = repo.seed(started({ startsAt: at(-48), endsAt: at(-1) }))
    await update.execute(v.id, dto({ endsAt: at(24) }), NOW)
    expect(repo.lastPatch).toEqual({ endsAt: at(24) })
  })
})

describe('UpdateCartRuleUseCase: encerrada à mão', () => {
  it('só o nome', async () => {
    const { update, repo } = make()
    const v = repo.seed(makeView({ startsAt: at(-5), endedAt: at(-1) }))
    await update.execute(v.id, dto({ name: 'Arquivada' }), NOW)
    expect(repo.lastPatch).toEqual({ name: 'Arquivada' })
    for (const b of [
      { endsAt: at(90) },
      { maxUses: 5 },
      { perCustomerUses: 5 },
      { code: 'ZZZ' },
      { params: {} }
    ]) {
      await expect(update.execute(v.id, dto(b), NOW)).rejects.toThrow(
        /encerrada.*só o nome/i
      )
    }
  })
})

describe('EndCartRuleUseCase', () => {
  it('encerra e devolve ENDED; segunda vez: 409; inexistente: 404', async () => {
    const { end, repo } = make()
    const v = repo.seed(makeView())
    const out = await end.execute(v.id, NOW)
    expect(out.status).toBe('ENDED')
    expect(out.endedAt).toEqual(NOW)
    await expect(end.execute(v.id, NOW)).rejects.toBeInstanceOf(
      ConflictException
    )
    await expect(end.execute(randomUUID() as UUID, NOW)).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  it('já vencida pelo prazo: 409', async () => {
    const { end, repo } = make()
    const v = repo.seed(makeView({ startsAt: at(-10), endsAt: at(-1) }))
    await expect(end.execute(v.id, NOW)).rejects.toBeInstanceOf(
      ConflictException
    )
  })
})

describe('DuplicateCartRuleUseCase', () => {
  it('devolve rascunho sem gravar: "(cópia)", código e datas vazios', async () => {
    const { duplicate, repo } = make()
    const v = repo.seed(
      makeView({
        name: 'Cupom X',
        code: 'CUPOMX',
        maxUses: 300,
        usesConsumed: 120,
        perCustomerUses: 1,
        minOrderTotal: '300.00',
        customerIds: [MODEL],
        params: { discountKind: 'AMOUNT', value: '30.00' }
      })
    )
    const draft = await duplicate.execute(v.id)
    expect(draft).toMatchObject({
      name: 'Cupom X (cópia)',
      kind: CartRuleKind.ORDER_DISCOUNT,
      code: null,
      startsAt: null,
      endsAt: null,
      maxUses: 300,
      perCustomerUses: 1,
      minOrderTotal: '300.00',
      customerIds: [MODEL],
      params: { discountKind: 'AMOUNT', value: '30.00' }
    })
    expect(draft).not.toHaveProperty('usesConsumed')
    expect(repo.rows.size).toBe(1)
  })

  it('nome longo cabe no limite com o sufixo; inexistente: 404', async () => {
    const { duplicate, repo } = make()
    const v = repo.seed(makeView({ name: 'a'.repeat(120) }))
    const draft = await duplicate.execute(v.id)
    expect(draft.name).toHaveLength(120)
    expect(draft.name.endsWith(' (cópia)')).toBe(true)
    await expect(
      duplicate.execute(randomUUID() as UUID)
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})

describe('GetCartRulePageUseCase e GetCartRuleUseCase', () => {
  it('repassa filtros (q aparado), usa página padrão e mapeia status e uso', async () => {
    const { page, repo } = make()
    repo.seed(
      makeView({
        maxUses: 10,
        usesConsumed: 4,
        reserved: 3,
        perCustomerUses: 2
      })
    )
    repo.seed(makeView({ maxUses: 5, usesConsumed: 5 }))
    repo.seed(makeView({ startsAt: at(2) }))
    repo.seed(makeView({ endedAt: at(-1) }))
    const out = await page.execute(
      { q: '  black ', kind: CartRuleKind.BUNDLE } as never,
      NOW
    )
    expect(repo.lastPage).toEqual({
      status: undefined,
      kind: 'BUNDLE',
      q: 'black',
      page: 1,
      limit: 20
    })
    expect(out).toMatchObject({ total: 4, page: 1, limit: 20 })
    expect(out.items.map((i) => i.status)).toEqual([
      'ACTIVE',
      'EXHAUSTED',
      'SCHEDULED',
      'ENDED'
    ])
    expect(out.items[0].usage).toEqual({
      consumed: 4,
      reserved: 3,
      remaining: 3,
      perCustomer: 2
    })
    expect(out.items[1].usage.remaining).toBe(0)
  })

  it('detalhe: 404 se não existe', async () => {
    const { get, repo } = make()
    const v = repo.seed(
      makeView({
        params: { buy: 2, get: 1, percentOff: '100.00' },
        kind: CartRuleKind.BUY_X_GET_Y
      })
    )
    expect((await get.execute(v.id, NOW)).params).toMatchObject({ buy: 2 })
    await expect(get.execute(randomUUID() as UUID, NOW)).rejects.toBeInstanceOf(
      NotFoundException
    )
  })
})
void MODEL_2
