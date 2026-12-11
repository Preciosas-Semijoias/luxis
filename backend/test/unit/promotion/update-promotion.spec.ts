import { BadRequestException, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import { randomUUID } from 'crypto'
import { UpdatePromotionUseCase } from '@/modules/promotion/application/use-cases/update-promotion.use-case'
import { PromotionKind } from '@/modules/promotion/domain/promotion.types'
import {
  at,
  FakeAdminRepo,
  makeCatalog,
  makeTarget,
  makeView,
  MODEL,
  MODEL_2,
  NOW
} from './promotion-fakes'

describe('UpdatePromotionUseCase', () => {
  let repo: FakeAdminRepo
  let useCase: UpdatePromotionUseCase

  beforeEach(() => {
    repo = new FakeAdminRepo()
    useCase = new UpdatePromotionUseCase(repo, makeCatalog() as never)
  })

  const run = (id: UUID, dto: Record<string, unknown>) =>
    useCase.execute(id, dto as never, NOW)
  const refuses = async (
    id: UUID,
    dto: Record<string, unknown>,
    msg: RegExp
  ) => {
    await expect(run(id, dto)).rejects.toThrow(BadRequestException)
    await expect(run(id, dto)).rejects.toThrow(msg)
  }

  const scheduled = () =>
    repo.seed(makeView({ startsAt: at(5), endsAt: at(50) }))
  const started = () =>
    repo.seed(makeView({ startsAt: at(-2), endsAt: at(50) }))

  it('promoção inexistente: 404', async () => {
    await expect(run(randomUUID() as UUID, { name: 'x' })).rejects.toThrow(
      NotFoundException
    )
  })

  describe('antes de começar', () => {
    it('troca nome, datas, tipo, alvos e valores', async () => {
      const p = scheduled()
      const dto = await run(p.id, {
        name: ' Nova ',
        startsAt: at(10),
        endsAt: at(20),
        kind: PromotionKind.PERCENT_OFF,
        targets: [{ value: '15' }]
      })
      expect(dto.name).toBe('Nova')
      expect(dto.kind).toBe(PromotionKind.PERCENT_OFF)
      expect(dto.targets).toHaveLength(1)
      expect(dto.targets[0].productModelId).toBeNull()
      expect(dto.targets[0].value).toBe('15.00')
    })

    it('aplica as mesmas validações da criação', async () => {
      const p = scheduled()
      await refuses(
        p.id,
        { targets: [{ productModelId: MODEL, value: '240.00' }] },
        /menor que o preço atual/i
      )
      await refuses(p.id, { endsAt: at(4) }, /término.*depois.*início/i)
      await refuses(p.id, { startsAt: at(60) }, /término.*depois.*início/i)
    })

    it('alvo com id que não é da promoção é recusado', async () => {
      const p = scheduled()
      await refuses(
        p.id,
        {
          targets: [
            { id: randomUUID(), productModelId: MODEL, value: '100.00' }
          ]
        },
        /alvo.*não pertence/i
      )
    })
  })

  describe('depois de começar', () => {
    it('aceita nome e endsAt', async () => {
      const p = started()
      const dto = await run(p.id, { name: 'Outro nome', endsAt: at(100) })
      expect(dto.name).toBe('Outro nome')
      expect(dto.endsAt).toEqual(at(100))
    })

    it('endsAt continua tendo que ser depois do início', async () => {
      const p = started()
      await refuses(p.id, { endsAt: at(-3) }, /término.*depois.*início/i)
    })

    it('recusa mudar startsAt e tipo', async () => {
      const p = started()
      await refuses(p.id, { startsAt: at(-1) }, /já começou.*início/i)
      await refuses(
        p.id,
        { kind: PromotionKind.PERCENT_OFF },
        /já começou.*tipo/i
      )
    })

    it('recusa trocar o alvo ou o valor', async () => {
      const p = started()
      const t = p.targets[0]
      await refuses(
        p.id,
        { targets: [{ id: t.id, productModelId: MODEL_2, value: '60.00' }] },
        /já começou.*alvo/i
      )
      await refuses(
        p.id,
        { targets: [{ id: t.id, productModelId: MODEL, value: '150.00' }] },
        /já começou.*valor/i
      )
      await refuses(
        p.id,
        { targets: [{ productModelId: MODEL_2, value: '60.00' }] },
        /já começou.*alvos/i
      )
      await refuses(p.id, { targets: [] }, /já começou.*alvos/i)
    })

    it('aceita aumentar o limite (e removê-lo)', async () => {
      const p = started()
      const t = p.targets[0]
      const same = { id: t.id, productModelId: MODEL, value: '160.00' }
      const dto = await run(p.id, { targets: [{ ...same, unitLimit: 25 }] })
      expect(dto.targets[0].unitLimit).toBe(25)
      expect(dto.targets[0].value).toBe('160.00')
      // omitido mantém o limite atual (nunca remove sem querer)
      const kept = await run(p.id, { targets: [{ ...same }] })
      expect(kept.targets[0].unitLimit).toBe(25)
      // null explícito remove
      const open = await run(p.id, {
        targets: [{ ...same, unitLimit: null }]
      })
      expect(open.targets[0].unitLimit).toBeNull()
    })

    it('recusa reduzir o limite ou criar limite onde não havia', async () => {
      const p = started()
      const t = p.targets[0]
      const same = { id: t.id, productModelId: MODEL, value: '160.00' }
      await refuses(
        p.id,
        { targets: [{ ...same, unitLimit: 9 }] },
        /limite.*só pode aumentar/i
      )
      const open = repo.seed(
        makeView({
          startsAt: at(-2),
          targets: [makeTarget({ unitLimit: null })]
        })
      )
      await refuses(
        open.id,
        {
          targets: [
            {
              id: open.targets[0].id,
              productModelId: MODEL,
              value: '160.00',
              unitLimit: 5
            }
          ]
        },
        /limite.*só pode aumentar/i
      )
    })

    it('limite igual ao atual é aceito', async () => {
      const p = started()
      const t = p.targets[0]
      await expect(
        run(p.id, {
          targets: [
            { id: t.id, productModelId: MODEL, value: '160.00', unitLimit: 10 }
          ]
        })
      ).resolves.toBeDefined()
    })
  })

  describe('campanha', () => {
    it('campaignId vai ao repositório (liga) e null desliga', async () => {
      const p = scheduled()
      const c = randomUUID()
      await expect(run(p.id, { campaignId: c })).resolves.toMatchObject({
        campaignId: c
      })
      await expect(run(p.id, { campaignId: null })).resolves.toMatchObject({
        campaignId: null
      })
    })
    it('sem campaignId no corpo o vínculo não muda', async () => {
      const c = randomUUID() as UUID
      const p = repo.seed(
        makeView({ startsAt: at(5), endsAt: at(50), campaignId: c })
      )
      await expect(run(p.id, { name: 'X' })).resolves.toMatchObject({
        campaignId: c
      })
    })
    it('encerrada à mão: não liga nem desliga', async () => {
      const p = repo.seed(
        makeView({ startsAt: at(-5), endedAt: at(-1), endsAt: at(50) })
      )
      await refuses(p.id, { campaignId: randomUUID() }, /encerrada/i)
    })
  })

  describe('encerrada', () => {
    it('à mão: só o nome muda', async () => {
      const p = repo.seed(
        makeView({ startsAt: at(-5), endedAt: at(-1), endsAt: at(50) })
      )
      await expect(run(p.id, { name: 'Rótulo' })).resolves.toMatchObject({
        name: 'Rótulo'
      })
      await refuses(p.id, { endsAt: at(100) }, /encerrada/i)
    })

    it('por prazo vencido (sem ended_at): prorrogar endsAt é permitido', async () => {
      const p = repo.seed(makeView({ startsAt: at(-50), endsAt: at(-1) }))
      const dto = await run(p.id, { endsAt: at(72) })
      expect(dto.endsAt).toEqual(at(72))
      expect(dto.endedAt).toBeNull()
    })

    it('à mão: nome sim; prazo, início, tipo e alvos não (mesmo no futuro)', async () => {
      const p = repo.seed(
        makeView({ startsAt: at(-5), endedAt: at(-1), endsAt: at(50) })
      )
      await refuses(p.id, { endsAt: at(500) }, /encerrada/i)
      await refuses(p.id, { startsAt: at(-5) }, /encerrada/i)
      await refuses(p.id, { kind: PromotionKind.PERCENT_OFF }, /encerrada/i)
      await refuses(p.id, { targets: [{ value: '1.00' }] }, /encerrada/i)
      const dto = await run(p.id, { name: 'Só o nome' })
      expect(dto.name).toBe('Só o nome')
      expect(dto.endsAt).toEqual(at(50))
    })
  })
})
