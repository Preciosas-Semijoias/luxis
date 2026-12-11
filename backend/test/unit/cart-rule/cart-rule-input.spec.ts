import { randomUUID, type UUID } from 'crypto'
import { BadRequestException } from '@nestjs/common'
import {
  normalizeRule,
  type RuleInput
} from '@/modules/cart-rule/application/services/cart-rule-input'
import {
  at,
  CATEGORY,
  CUSTOMER,
  FakeCartRuleAdminRepo,
  makeCatalog,
  MODEL,
  MODEL_2
} from './cart-rule-admin-fakes'

const admin = new FakeCartRuleAdminRepo()
const deps = { catalog: makeCatalog(), admin }

const base = (over: Partial<RuleInput> = {}): RuleInput => ({
  name: 'Regra',
  kind: 'ORDER_DISCOUNT' as never,
  startsAt: at(1),
  endsAt: at(24),
  scope: { all: true },
  params: { discountKind: 'PERCENT', value: '10' },
  ...over
})
const bxgy = (params: unknown) => base({ kind: 'BUY_X_GET_Y' as never, params })
const bundle = (params: unknown) => base({ kind: 'BUNDLE' as never, params })

const rejects = async (input: RuleInput, msg: RegExp) => {
  const err = await normalizeRule(input, deps).catch((e) => e)
  expect(err).toBeInstanceOf(BadRequestException)
  expect(String((err as BadRequestException).message)).toMatch(msg)
}

describe('normalizeRule: parâmetros por tipo', () => {
  it('desconto de pedido válido é normalizado (2 casas, defaults)', async () => {
    const w = await normalizeRule(base(), deps)
    expect(w).toMatchObject({
      code: null,
      stackable: true,
      priority: 100,
      excludePromoted: false,
      firstPurchaseOnly: false,
      maxUses: null,
      perCustomerUses: null,
      minOrderTotal: null,
      minItems: null,
      customerIds: [],
      scope: { models: [], categories: [], all: true },
      params: { discountKind: 'PERCENT', value: '10.00' }
    })
  })

  it('percentual: entre 0 e 100, exclusive de 100', async () => {
    await rejects(
      base({ params: { discountKind: 'PERCENT', value: '100' } }),
      /menor que 100/i
    )
    await rejects(
      base({ params: { discountKind: 'PERCENT', value: '0' } }),
      /maior que zero/i
    )
    await rejects(
      base({ params: { discountKind: 'PERCENT', value: '100.5' } }),
      /menor que 100/i
    )
    await rejects(
      base({ params: { discountKind: 'PERCENT', value: '-5' } }),
      /valor/i
    )
    expect(
      (
        await normalizeRule(
          base({ params: { discountKind: 'PERCENT', value: '99.99' } }),
          deps
        )
      ).params
    ).toMatchObject({ value: '99.99' })
  })

  it('valores em reais: positivos, até 2 casas e com teto de dígitos (cabe em numeric(12,2))', async () => {
    await rejects(
      base({ params: { discountKind: 'AMOUNT', value: '0' } }),
      /maior que zero/i
    )
    await rejects(
      base({ params: { discountKind: 'AMOUNT', value: '10.123' } }),
      /valor/i
    )
    await rejects(
      base({ params: { discountKind: 'AMOUNT', value: '99999999999.00' } }),
      /valor/i
    )
    await rejects(
      base({ params: { discountKind: 'AMOUNT', value: 'abc' } }),
      /valor/i
    )
    await rejects(
      base({ params: { discountKind: 'AMOUNT', value: 30 } }),
      /valor/i
    )
    const w = await normalizeRule(
      base({
        params: { discountKind: 'AMOUNT', value: '30', maxDiscount: undefined }
      }),
      deps
    )
    expect(w.params).toMatchObject({ discountKind: 'AMOUNT', value: '30.00' })
  })

  it('teto de desconto: só em percentual e positivo', async () => {
    const w = await normalizeRule(
      base({
        params: { discountKind: 'PERCENT', value: '10', maxDiscount: '30' }
      }),
      deps
    )
    expect(w.params).toMatchObject({ maxDiscount: '30.00' })
    await rejects(
      base({
        params: { discountKind: 'PERCENT', value: '10', maxDiscount: '0' }
      }),
      /teto/i
    )
    await rejects(
      base({
        params: { discountKind: 'AMOUNT', value: '10', maxDiscount: '30' }
      }),
      /teto.*percentual/i
    )
  })

  it('tipo de desconto desconhecido e parâmetro extra: 400', async () => {
    await rejects(
      base({ params: { discountKind: 'OUTRO', value: '10' } }),
      /tipo de desconto/i
    )
    await rejects(
      base({ params: { discountKind: 'PERCENT', value: '10', xpto: 1 } }),
      /parâmetro/i
    )
    await rejects(base({ params: null }), /parâmetros/i)
  })

  it('faixas: todas por peças ou todas por total (misturar é recusado)', async () => {
    await rejects(
      base({
        params: {
          discountKind: 'PERCENT',
          value: '10',
          tiers: [
            { by: 'ITEMS', min: '3', value: '10' },
            { by: 'TOTAL', min: '300', value: '15' }
          ]
        }
      }),
      /faixas.*mesmo critério/i
    )
  })

  it('faixas: mínimo estritamente crescente, valores válidos', async () => {
    const tiers = (t: unknown[]) =>
      base({ params: { discountKind: 'PERCENT', value: '10', tiers: t } })
    await rejects(
      tiers([
        { by: 'ITEMS', min: '5', value: '15' },
        { by: 'ITEMS', min: '3', value: '10' }
      ]),
      /crescente/i
    )
    await rejects(
      tiers([
        { by: 'ITEMS', min: '3', value: '10' },
        { by: 'ITEMS', min: '3', value: '12' }
      ]),
      /crescente/i
    )
    await rejects(tiers([{ by: 'ITEMS', min: '2.5', value: '10' }]), /inteiro/i)
    await rejects(tiers([{ by: 'ITEMS', min: '0', value: '10' }]), /inteiro/i)
    await rejects(
      tiers([{ by: 'TOTAL', min: '0', value: '10' }]),
      /maior que zero/i
    )
    await rejects(
      tiers([{ by: 'ITEMS', min: '3', value: '100' }]),
      /menor que 100/i
    )
    await rejects(tiers([{ by: 'XX', min: '3', value: '10' }]), /faixa/i)
    const w = await normalizeRule(
      tiers([
        { by: 'ITEMS', min: '3', value: '10' },
        { by: 'ITEMS', min: '5', value: '15' }
      ]),
      deps
    )
    expect(w.params).toMatchObject({
      tiers: [
        { by: 'ITEMS', min: '3', value: '10.00' },
        { by: 'ITEMS', min: '5', value: '15.00' }
      ]
    })
    const total = await normalizeRule(
      base({
        params: {
          discountKind: 'AMOUNT',
          value: '20',
          tiers: [
            { by: 'TOTAL', min: '300', value: '30' },
            { by: 'TOTAL', min: '500.5', value: '60' }
          ]
        }
      }),
      deps
    )
    expect(total.params).toMatchObject({
      tiers: [
        { by: 'TOTAL', min: '300.00', value: '30.00' },
        { by: 'TOTAL', min: '500.50', value: '60.00' }
      ]
    })
  })

  it('compre X leve Y: X e Y inteiros positivos, percentual em (0, 100]', async () => {
    const w = await normalizeRule(bxgy({ buy: 2, get: 1 }), deps)
    expect(w.params).toEqual({ buy: 2, get: 1, percentOff: '100.00' })
    expect(
      (await normalizeRule(bxgy({ buy: 3, get: 2, percentOff: '50' }), deps))
        .params
    ).toMatchObject({ percentOff: '50.00' })
    await rejects(bxgy({ buy: 0, get: 1 }), /compre.*inteiro/i)
    await rejects(bxgy({ buy: 2, get: 0 }), /leve.*inteiro/i)
    await rejects(bxgy({ buy: 1.5, get: 1 }), /compre.*inteiro/i)
    await rejects(bxgy({ buy: '2', get: 1 }), /compre.*inteiro/i)
    await rejects(bxgy({ buy: 2, get: 1000001 }), /leve/i)
    await rejects(bxgy({ buy: 2, get: 1, percentOff: '0' }), /maior que zero/i)
    await rejects(bxgy({ buy: 2, get: 1, percentOff: '100.01' }), /100/i)
  })

  it('combo: itens com quantidade >= 1, 2 unidades no total, sem modelo repetido, preço abaixo da soma', async () => {
    const ok = await normalizeRule(
      bundle({
        items: [
          { productModelId: MODEL, quantity: 1 },
          { productModelId: MODEL_2, quantity: 1 }
        ],
        bundlePrice: '150'
      }),
      deps
    )
    expect(ok.params).toEqual({
      items: [
        { productModelId: MODEL, quantity: 1 },
        { productModelId: MODEL_2, quantity: 1 }
      ],
      bundlePrice: '150.00'
    })
    const items2 = [
      { productModelId: MODEL, quantity: 1 },
      { productModelId: MODEL_2, quantity: 1 }
    ]
    await rejects(
      bundle({
        items: [{ productModelId: MODEL, quantity: 1 }],
        bundlePrice: '50'
      }),
      /duas unidades/i
    )
    await rejects(
      bundle({
        items: [
          { productModelId: MODEL, quantity: 0 },
          { productModelId: MODEL_2, quantity: 3 }
        ],
        bundlePrice: '50'
      }),
      /quantidade/i
    )
    await rejects(
      bundle({
        items: [
          { productModelId: MODEL, quantity: 1.5 },
          { productModelId: MODEL_2, quantity: 3 }
        ],
        bundlePrice: '50'
      }),
      /quantidade/i
    )
    await rejects(bundle({ items: [], bundlePrice: '50' }), /itens/i)
    await rejects(
      bundle({
        items: [
          { productModelId: MODEL, quantity: 1 },
          { productModelId: MODEL, quantity: 2 }
        ],
        bundlePrice: '50'
      }),
      /repetid/i
    )
    await rejects(
      bundle({ items: items2, bundlePrice: '180' }),
      /menor que a soma/i
    )
    await rejects(
      bundle({ items: items2, bundlePrice: '200' }),
      /menor que a soma/i
    )
    await rejects(
      bundle({ items: items2, bundlePrice: '0' }),
      /maior que zero/i
    )
    await rejects(
      bundle({
        items: [
          { productModelId: 'x', quantity: 1 },
          { productModelId: MODEL_2, quantity: 1 }
        ],
        bundlePrice: '10'
      }),
      /peça/i
    )
    await rejects(
      bundle({
        items: [
          { productModelId: randomUUID(), quantity: 1 },
          { productModelId: MODEL_2, quantity: 1 }
        ],
        bundlePrice: '10'
      }),
      /peça.*não encontrada/i
    )
    // dois do mesmo modelo contam como quantidade 2: 100*2 = 200
    await normalizeRule(
      bundle({
        items: [{ productModelId: MODEL, quantity: 2 }],
        bundlePrice: '199.99'
      }),
      deps
    )
    await rejects(
      bundle({
        items: [{ productModelId: MODEL, quantity: 2 }],
        bundlePrice: '200'
      }),
      /menor que a soma/i
    )
  })

  it('combo: o escopo precisa cobrir todos os modelos do combo', async () => {
    const params = {
      items: [
        { productModelId: MODEL, quantity: 1 },
        { productModelId: MODEL_2, quantity: 1 }
      ],
      bundlePrice: '150'
    }
    await rejects(
      base({ kind: 'BUNDLE' as never, params, scope: { models: [MODEL] } }),
      /escopo.*combo/i
    )
    await normalizeRule(
      base({
        kind: 'BUNDLE' as never,
        params,
        scope: { categories: [CATEGORY] }
      }),
      deps
    )
    await normalizeRule(
      base({
        kind: 'BUNDLE' as never,
        params,
        scope: { models: [MODEL, MODEL_2] }
      }),
      deps
    )
  })

  it('tipo desconhecido: 400', async () => {
    await rejects(base({ kind: 'OUTRO' as never }), /tipo/i)
  })
})

describe('normalizeRule: campos comuns', () => {
  it('código: trim + maiúsculas; 3 a 32 de [A-Z0-9_-]; vazio é inválido (ausente/null = automática)', async () => {
    expect(
      (await normalizeRule(base({ code: '  black-10 ' }), deps)).code
    ).toBe('BLACK-10')
    expect((await normalizeRule(base({ code: null }), deps)).code).toBeNull()
    expect(
      (await normalizeRule(base({ code: undefined }), deps)).code
    ).toBeNull()
    for (const bad of [
      '',
      '   ',
      'ab',
      'a'.repeat(33),
      'ab cd',
      'olá123',
      'a$b',
      'a.b'
    ])
      await rejects(base({ code: bad }), /código/i)
    await normalizeRule(base({ code: 'A'.repeat(32) }), deps)
    await normalizeRule(base({ code: 'abc' }), deps)
  })

  it('janela: fim depois do início', async () => {
    await rejects(
      base({ startsAt: at(5), endsAt: at(5) }),
      /término.*depois.*início/i
    )
    await rejects(
      base({ startsAt: at(5), endsAt: at(1) }),
      /término.*depois.*início/i
    )
    await rejects(base({ startsAt: new Date('x') }), /início/i)
  })

  it('limite por cliente: cupom omitido vira 1; null explícito = sem limite; automática segue sem limite', async () => {
    const coupon = await normalizeRule(base({ code: 'natal10' }), deps)
    expect(coupon.perCustomerUses).toBe(1)
    const unlimited = await normalizeRule(
      base({ code: 'natal10', perCustomerUses: null }),
      deps
    )
    expect(unlimited.perCustomerUses).toBeNull()
    const three = await normalizeRule(
      base({ code: 'natal10', perCustomerUses: 3 }),
      deps
    )
    expect(three.perCustomerUses).toBe(3)
    const auto = await normalizeRule(base(), deps)
    expect(auto.perCustomerUses).toBeNull()
  })

  it('limites de uso: max_uses 1..1.000.000 e por cliente >= 1 (inteiros)', async () => {
    await normalizeRule(base({ maxUses: 1_000_000, perCustomerUses: 1 }), deps)
    for (const v of [0, -1, 1_000_001, 1.5, 3e9, Number.NaN])
      await rejects(base({ maxUses: v }), /limite.*usos/i)
    for (const v of [0, -2, 2.5, 3e9])
      await rejects(base({ perCustomerUses: v }), /por cliente/i)
    expect(
      (await normalizeRule(base({ maxUses: null }), deps)).maxUses
    ).toBeNull()
  })

  it('valor mínimo e mínimo de peças', async () => {
    const w = await normalizeRule(
      base({ minOrderTotal: '300', minItems: 3 }),
      deps
    )
    expect(w).toMatchObject({ minOrderTotal: '300.00', minItems: 3 })
    await rejects(base({ minOrderTotal: '0' }), /valor mínimo/i)
    await rejects(base({ minOrderTotal: '99999999999' }), /valor mínimo/i)
    await rejects(base({ minItems: 0 }), /mínimo de peças/i)
    await rejects(base({ minItems: 2.5 }), /mínimo de peças/i)
  })

  it('prioridade e somável: inteiros em faixa sã', async () => {
    const w = await normalizeRule(base({ priority: 5, stackable: false }), deps)
    expect(w).toMatchObject({ priority: 5, stackable: false })
    for (const v of [-1, 10001, 1.5])
      await rejects(base({ priority: v }), /prioridade/i)
  })

  it('escopo: ao menos modelos, categorias ou catálogo todo; existem; sem repetidos', async () => {
    await rejects(base({ scope: {} }), /escopo/i)
    await rejects(
      base({ scope: { models: [], categories: [], all: false } }),
      /escopo/i
    )
    await rejects(
      base({ scope: { models: [randomUUID()] } }),
      /peça.*não encontrada/i
    )
    await rejects(
      base({ scope: { categories: [randomUUID()] } }),
      /categoria.*não encontrada/i
    )
    await rejects(base({ scope: { models: [MODEL, MODEL] } }), /repetid/i)
    const w = await normalizeRule(
      base({ scope: { models: [MODEL], categories: [CATEGORY] } }),
      deps
    )
    expect(w.scope).toEqual({
      models: [MODEL],
      categories: [CATEGORY],
      all: false
    })
    // catálogo todo domina: listas ignoradas
    const all = await normalizeRule(
      base({ scope: { all: true, models: [MODEL] } }),
      deps
    )
    expect(all.scope).toEqual({ models: [], categories: [], all: true })
  })

  it('clientes exclusivas precisam existir e não repetir', async () => {
    await rejects(
      base({ customerIds: [randomUUID()] }),
      /cliente.*não encontrada/i
    )
    await rejects(base({ customerIds: [CUSTOMER, CUSTOMER] }), /repetid/i)
    const w = await normalizeRule(base({ customerIds: [CUSTOMER] }), deps)
    expect(w.customerIds).toEqual([CUSTOMER as UUID])
  })
})
