import type { UUID } from 'crypto'
import type { CatalogQueryRepository } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import {
  PromotionKind,
  type PromotionCandidate
} from '@/modules/promotion/domain/promotion.types'
import type { PromotionRepository } from '@/modules/promotion/domain/repositories/promotion.repository'

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as UUID
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' as UUID
const CAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' as UUID
const NOW = new Date('2026-12-06T12:00:00Z')

const candidate = (
  over: Partial<PromotionCandidate> = {}
): PromotionCandidate => ({
  promotionId: 'p1' as UUID,
  targetId: 't1' as UUID,
  kind: PromotionKind.FIXED_PRICE,
  value: '60.00',
  startsAt: new Date('2026-12-01T00:00:00Z'),
  endsAt: new Date('2026-12-31T00:00:00Z'),
  createdAt: new Date('2026-11-30T00:00:00Z'),
  productModelId: A,
  categoryId: null,
  unitLimit: null,
  unitsConsumed: 0,
  reserved: 0,
  ...over
})

function makeService(candidates: PromotionCandidate[]) {
  const catalog = {
    findVisibleByModelIds: async (ids: string[]) =>
      ids
        .filter((id) => id === A || id === B)
        .map((id) => ({
          modelId: id,
          categoryId: CAT,
          suggestedPrice: '100.00'
        })),
    findPricesByModelIds: async () => []
  } as unknown as CatalogQueryRepository
  const findCandidates = jest.fn(async () => candidates)
  const promotions = { findCandidates } as unknown as PromotionRepository
  return {
    service: new PricingService(catalog, promotions, {} as never),
    findCandidates
  }
}

describe('PricingService com promoções', () => {
  it('sem promoção a cotação é a de sempre, com os campos novos nulos', async () => {
    const { service } = makeService([])
    const q = await service.quoteForCheckout(
      [{ productModelId: A, quantity: 3 }],
      NOW
    )
    expect(q.lines).toEqual([
      {
        productModelId: A,
        quantity: 3,
        unitPrice: '100.00',
        basePrice: '100.00',
        promotionId: null,
        promotionTargetId: null
      }
    ])
  })

  it('promoção sem limite cobre a quantidade toda', async () => {
    const { service } = makeService([candidate()])
    const q = await service.quoteForCheckout(
      [{ productModelId: A, quantity: 4 }],
      NOW
    )
    expect(q.lines).toEqual([
      {
        productModelId: A,
        quantity: 4,
        unitPrice: '60.00',
        basePrice: '100.00',
        promotionId: 'p1',
        promotionTargetId: 't1'
      }
    ])
  })

  it('restam 5 e quantidade 7: linha promocional de 5 e outra de 2 a preço normal', async () => {
    const { service } = makeService([
      candidate({ unitLimit: 10, unitsConsumed: 3, reserved: 2 })
    ])
    const q = await service.quoteForCheckout(
      [{ productModelId: A, quantity: 7 }],
      NOW
    )
    expect(q.lines).toEqual([
      {
        productModelId: A,
        quantity: 5,
        unitPrice: '60.00',
        basePrice: '100.00',
        promotionId: 'p1',
        promotionTargetId: 't1'
      },
      {
        productModelId: A,
        quantity: 2,
        unitPrice: '100.00',
        basePrice: '100.00',
        promotionId: null,
        promotionTargetId: null
      }
    ])
  })

  it('remaining 0: só preço normal', async () => {
    const { service } = makeService([
      candidate({ unitLimit: 5, unitsConsumed: 5 })
    ])
    const q = await service.quoteForCheckout(
      [{ productModelId: A, quantity: 2 }],
      NOW
    )
    expect(q.lines).toEqual([
      {
        productModelId: A,
        quantity: 2,
        unitPrice: '100.00',
        basePrice: '100.00',
        promotionId: null,
        promotionTargetId: null
      }
    ])
  })

  it('duas linhas do mesmo modelo dividem o que resta da promoção', async () => {
    const { service } = makeService([candidate({ unitLimit: 3 })])
    const q = await service.quoteForCheckout(
      [
        { productModelId: A, quantity: 2 },
        { productModelId: A, quantity: 2 }
      ],
      NOW
    )
    expect(q.lines.map((l) => [l.quantity, l.unitPrice])).toEqual([
      [2, '60.00'],
      [1, '60.00'],
      [1, '100.00']
    ])
  })

  it('consulta candidatos uma vez só na cotação', async () => {
    const { service, findCandidates } = makeService([])
    await service.quoteForCheckout(
      [
        { productModelId: A, quantity: 1 },
        { productModelId: B, quantity: 1 }
      ],
      NOW
    )
    expect(findCandidates).toHaveBeenCalledTimes(1)
  })

  it('resolveForCatalog chama o repositório uma vez para N modelos', async () => {
    const { service, findCandidates } = makeService([candidate()])
    const map = await service.resolveForCatalog(
      [
        { modelId: A, categoryId: CAT, basePrice: '100.00' },
        { modelId: B, categoryId: CAT, basePrice: '100.00' }
      ],
      NOW
    )
    expect(findCandidates).toHaveBeenCalledTimes(1)
    expect(findCandidates).toHaveBeenCalledWith([A, B], [CAT], NOW, undefined)
    expect(map.get(A)?.unitPrice).toBe('60.00')
    expect(map.get(B)?.promotionId).toBeNull()
  })

  it('resolveForCatalog sem modelos não consulta', async () => {
    const { service, findCandidates } = makeService([])
    expect((await service.resolveForCatalog([], NOW)).size).toBe(0)
    expect(findCandidates).not.toHaveBeenCalled()
  })
})
