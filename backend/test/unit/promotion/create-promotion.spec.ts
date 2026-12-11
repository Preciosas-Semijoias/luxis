import { BadRequestException } from '@nestjs/common'
import type { UUID } from 'crypto'
import { randomUUID } from 'crypto'
import { CreatePromotionUseCase } from '@/modules/promotion/application/use-cases/create-promotion.use-case'
import {
  PromotionKind,
  PromotionStatus
} from '@/modules/promotion/domain/promotion.types'
import {
  ADMIN,
  at,
  CATEGORY,
  FakeAdminRepo,
  makeCatalog,
  MODEL,
  MODEL_2,
  NOW
} from './promotion-fakes'

describe('CreatePromotionUseCase', () => {
  let repo: FakeAdminRepo
  let useCase: CreatePromotionUseCase

  beforeEach(() => {
    repo = new FakeAdminRepo()
    useCase = new CreatePromotionUseCase(repo, makeCatalog() as never)
  })

  const input = (over: Record<string, unknown> = {}) => ({
    name: '  Black Friday ',
    kind: PromotionKind.FIXED_PRICE,
    startsAt: at(2),
    endsAt: at(48),
    targets: [{ productModelId: MODEL, value: '160.00', unitLimit: 5 }],
    ...over
  })
  const run = (over: Record<string, unknown> = {}) =>
    useCase.execute(ADMIN, input(over) as never, NOW)
  const refuses = async (over: Record<string, unknown>, msg: RegExp) => {
    const before = repo.rows.size
    await expect(run(over)).rejects.toThrow(BadRequestException)
    await expect(run(over)).rejects.toThrow(msg)
    expect(repo.rows.size).toBe(before)
  }

  it('campaignId segue ao repositório; sem ele fica nulo', async () => {
    const c = randomUUID()
    const ligada = await run({ campaignId: c })
    expect(repo.rows.get(ligada.id as UUID)?.campaignId).toBe(c)
    const solta = await run()
    expect(repo.rows.get(solta.id as UUID)?.campaignId).toBeNull()
  })

  it('cria a promoção válida (nome aparado, autor gravado) e devolve o detalhe', async () => {
    const dto = await run()
    expect(dto.name).toBe('Black Friday')
    expect(dto.status).toBe(PromotionStatus.SCHEDULED)
    expect(repo.rows.get(dto.id as UUID)?.createdBy).toBe(ADMIN.id)
    expect(dto.targets).toHaveLength(1)
    expect(dto.targets[0]).toMatchObject({
      productModelId: MODEL,
      value: '160.00',
      unitLimit: 5,
      consumed: 0,
      reserved: 0,
      remaining: 5
    })
  })

  it('percentual por categoria e catálogo todo, sem limite, é válido', async () => {
    const dto = await run({
      kind: PromotionKind.PERCENT_OFF,
      targets: [{ categoryId: CATEGORY, value: '10' }, { value: '5.5' }]
    })
    expect(dto.targets.map((t) => t.remaining)).toEqual([null, null])
    expect(dto.targets.map((t) => t.value)).toEqual(['10.00', '5.50'])
  })

  it('endsAt precisa ser depois de startsAt', async () => {
    await refuses({ endsAt: at(2) }, /término.*depois.*início/i)
    await refuses({ endsAt: at(1) }, /término.*depois.*início/i)
  })

  it('exige ao menos um alvo e recusa alvo repetido', async () => {
    await refuses({ targets: [] }, /ao menos um alvo/i)
    await refuses(
      {
        targets: [
          { productModelId: MODEL, value: '100.00' },
          { productModelId: MODEL, value: '90.00' }
        ]
      },
      /repetido/i
    )
  })

  it('preço fixo só vale por modelo (categoria e catálogo todo recusam)', async () => {
    await refuses(
      { targets: [{ categoryId: CATEGORY, value: '100.00' }] },
      /preço fixo.*modelo/i
    )
    await refuses({ targets: [{ value: '100.00' }] }, /preço fixo.*modelo/i)
  })

  it('limite de unidades só por modelo', async () => {
    const pct = { kind: PromotionKind.PERCENT_OFF }
    await refuses(
      {
        ...pct,
        targets: [{ categoryId: CATEGORY, value: '10', unitLimit: 3 }]
      },
      /limite.*modelo/i
    )
    await refuses(
      { ...pct, targets: [{ value: '10', unitLimit: 3 }] },
      /limite.*modelo/i
    )
  })

  it('limite inteiro maior que zero', async () => {
    await refuses(
      { targets: [{ productModelId: MODEL, value: '100.00', unitLimit: 0 }] },
      /limite.*maior que zero/i
    )
    await refuses(
      { targets: [{ productModelId: MODEL, value: '100.00', unitLimit: 1.5 }] },
      /limite.*maior que zero/i
    )
  })

  it('percentual de 0 a 100: zero, 100 e acima recusam; 99,99 passa', async () => {
    const pct = (value: string) => ({
      kind: PromotionKind.PERCENT_OFF,
      targets: [{ value }]
    })
    await refuses(pct('100.01'), /percentual.*100/i)
    await refuses(pct('0'), /maior que zero/i)
    await refuses(pct('100'), /menor que 100/i)
    await expect(run(pct('99.99'))).resolves.toBeDefined()
  })

  it('valor mal formado ou negativo', async () => {
    await refuses(
      { targets: [{ productModelId: MODEL, value: 'abc' }] },
      /valor inválido/i
    )
    await refuses(
      { targets: [{ productModelId: MODEL, value: '-5' }] },
      /valor inválido/i
    )
    await refuses(
      { targets: [{ productModelId: MODEL, value: '10.999' }] },
      /valor inválido/i
    )
  })

  it('preço fixo precisa ser menor que o preço base atual', async () => {
    await refuses(
      { targets: [{ productModelId: MODEL, value: '240.00' }] },
      /menor que o preço atual/i
    )
    await refuses(
      { targets: [{ productModelId: MODEL_2, value: '150.00' }] },
      /menor que o preço atual/i
    )
    await expect(
      run({ targets: [{ productModelId: MODEL, value: '239.99' }] })
    ).resolves.toBeDefined()
  })

  it('modelo e categoria no mesmo alvo, modelo ou categoria inexistentes', async () => {
    await refuses(
      {
        kind: PromotionKind.PERCENT_OFF,
        targets: [{ productModelId: MODEL, categoryId: CATEGORY, value: '10' }]
      },
      /modelo ou uma categoria/i
    )
    await refuses(
      {
        targets: [{ productModelId: randomUUID(), value: '10.00' }]
      },
      /peça.*não encontrada/i
    )
    await refuses(
      {
        kind: PromotionKind.PERCENT_OFF,
        targets: [{ categoryId: randomUUID(), value: '10' }]
      },
      /categoria.*não encontrada/i
    )
  })
})
