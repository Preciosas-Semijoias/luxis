import { ConflictException, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import { randomUUID } from 'crypto'
import { DuplicatePromotionUseCase } from '@/modules/promotion/application/use-cases/duplicate-promotion.use-case'
import { EndPromotionUseCase } from '@/modules/promotion/application/use-cases/end-promotion.use-case'
import { GetPromotionPageUseCase } from '@/modules/promotion/application/use-cases/get-promotion-page.use-case'
import { GetPromotionUseCase } from '@/modules/promotion/application/use-cases/get-promotion.use-case'
import { PromotionStatus } from '@/modules/promotion/domain/promotion.types'
import {
  at,
  FakeAdminRepo,
  makeTarget,
  makeView,
  MODEL,
  NOW
} from './promotion-fakes'

describe('GetPromotionUseCase', () => {
  it('traz status calculado e, por alvo, consumed/reserved/remaining', async () => {
    const repo = new FakeAdminRepo()
    const p = repo.seed(
      makeView({
        targets: [
          makeTarget({ unitLimit: 10, unitsConsumed: 3, reserved: 2 }),
          makeTarget({ productModelId: null, unitLimit: null })
        ]
      })
    )
    const dto = await new GetPromotionUseCase(repo).execute(p.id, NOW)
    expect(dto.status).toBe(PromotionStatus.ACTIVE)
    expect(dto.targets[0]).toMatchObject({
      consumed: 3,
      reserved: 2,
      remaining: 5
    })
    expect(dto.targets[1].remaining).toBeNull()
  })

  it('EXHAUSTED quando todos os alvos limitados foram consumidos', async () => {
    const repo = new FakeAdminRepo()
    const p = repo.seed(
      makeView({
        targets: [makeTarget({ unitLimit: 4, unitsConsumed: 4, reserved: 0 })]
      })
    )
    const dto = await new GetPromotionUseCase(repo).execute(p.id, NOW)
    expect(dto.status).toBe(PromotionStatus.EXHAUSTED)
    expect(dto.targets[0].remaining).toBe(0)
  })

  it('remaining nunca fica negativo com muitas reservas', async () => {
    const repo = new FakeAdminRepo()
    const p = repo.seed(
      makeView({
        targets: [makeTarget({ unitLimit: 4, unitsConsumed: 3, reserved: 6 })]
      })
    )
    const dto = await new GetPromotionUseCase(repo).execute(p.id, NOW)
    expect(dto.targets[0].remaining).toBe(0)
  })

  it('inexistente: 404', async () => {
    await expect(
      new GetPromotionUseCase(new FakeAdminRepo()).execute(
        randomUUID() as UUID,
        NOW
      )
    ).rejects.toThrow(NotFoundException)
  })
})

describe('GetPromotionPageUseCase', () => {
  it('repassa filtros, página padrão e devolve itens com status', async () => {
    const repo = new FakeAdminRepo()
    repo.seed(makeView({ startsAt: at(3), endsAt: at(9) }))
    const out = await new GetPromotionPageUseCase(repo).execute(
      { status: PromotionStatus.SCHEDULED, q: ' black ' },
      NOW
    )
    expect(repo.lastPage).toEqual({
      status: PromotionStatus.SCHEDULED,
      q: 'black',
      page: 1,
      limit: 20
    })
    expect(out).toMatchObject({ total: 1, page: 1, limit: 20 })
    expect(out.items[0].status).toBe(PromotionStatus.SCHEDULED)
  })
})

describe('EndPromotionUseCase', () => {
  it('grava ended_at agora e devolve ENDED', async () => {
    const repo = new FakeAdminRepo()
    const p = repo.seed(makeView())
    const dto = await new EndPromotionUseCase(repo).execute(p.id, NOW)
    expect(repo.rows.get(p.id)?.endedAt).toEqual(NOW)
    expect(dto.status).toBe(PromotionStatus.ENDED)
  })

  it('já encerrada (à mão ou por data): 409; inexistente: 404', async () => {
    const repo = new FakeAdminRepo()
    const manual = repo.seed(makeView({ endedAt: at(-1) }))
    const byDate = repo.seed(makeView({ startsAt: at(-10), endsAt: at(-2) }))
    const uc = new EndPromotionUseCase(repo)
    await expect(uc.execute(manual.id, NOW)).rejects.toThrow(ConflictException)
    await expect(uc.execute(byDate.id, NOW)).rejects.toThrow(ConflictException)
    await expect(uc.execute(randomUUID() as UUID, NOW)).rejects.toThrow(
      NotFoundException
    )
  })

  it('agendada também pode ser encerrada (cancelada)', async () => {
    const repo = new FakeAdminRepo()
    const p = repo.seed(makeView({ startsAt: at(5), endsAt: at(9) }))
    const dto = await new EndPromotionUseCase(repo).execute(p.id, NOW)
    expect(dto.status).toBe(PromotionStatus.ENDED)
  })
})

describe('DuplicatePromotionUseCase', () => {
  it('devolve o rascunho: nome "(cópia)", alvos e valores, datas vazias, sem gravar', async () => {
    const repo = new FakeAdminRepo()
    const p = repo.seed(
      makeView({
        name: 'Black Friday',
        targets: [
          makeTarget({
            productModelId: MODEL,
            value: '160.00',
            unitLimit: 10,
            unitsConsumed: 7
          })
        ]
      })
    )
    const draft = await new DuplicatePromotionUseCase(repo).execute(p.id)
    expect(draft).toEqual({
      name: 'Black Friday (cópia)',
      kind: p.kind,
      startsAt: null,
      endsAt: null,
      targets: [
        {
          productModelId: MODEL,
          categoryId: null,
          value: '160.00',
          unitLimit: 10
        }
      ]
    })
    expect(repo.rows.size).toBe(1)
  })

  it('nome comprido é cortado para caber no limite', async () => {
    const repo = new FakeAdminRepo()
    const p = repo.seed(makeView({ name: 'x'.repeat(120) }))
    const draft = await new DuplicatePromotionUseCase(repo).execute(p.id)
    expect(draft.name.length).toBeLessThanOrEqual(120)
    expect(draft.name.endsWith(' (cópia)')).toBe(true)
  })

  it('inexistente: 404', async () => {
    await expect(
      new DuplicatePromotionUseCase(new FakeAdminRepo()).execute(
        randomUUID() as UUID
      )
    ).rejects.toThrow(NotFoundException)
  })
})
