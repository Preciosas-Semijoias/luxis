import type { CatalogQueryRepository } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type { PromotionRepository } from '@/modules/promotion/domain/repositories/promotion.repository'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

function makeService(
  visible: Record<string, string>,
  all: Record<string, string> = visible
) {
  const repo = {
    findVisibleByModelIds: async (ids: string[]) =>
      ids
        .filter((id) => id in visible)
        .map((id) => ({
          modelId: id,
          categoryId: C,
          suggestedPrice: visible[id]
        })),
    findPricesByModelIds: async (ids: string[]) =>
      ids
        .filter((id) => id in all)
        .map((id) => ({ modelId: id, categoryId: C, suggestedPrice: all[id] }))
  } as unknown as CatalogQueryRepository
  const promotions = {
    findCandidates: async () => []
  } as unknown as PromotionRepository
  return new PricingService(repo, promotions, {} as never)
}

describe('PricingService', () => {
  describe('quoteForCheckout', () => {
    it('devolve o suggestedPrice com duas casas para modelo visível', async () => {
      const q = await makeService({ [A]: '99.9' }).quoteForCheckout([
        { productModelId: A, quantity: 3 }
      ])
      expect(q.lines).toEqual([
        {
          productModelId: A,
          quantity: 3,
          unitPrice: '99.90',
          basePrice: '99.90',
          promotionId: null,
          promotionTargetId: null
        }
      ])
      expect(q.unavailable).toEqual([])
    })

    it('modelo visível com preço 0 vai para unavailable', async () => {
      const q = await makeService({ [A]: '0.00' }).quoteForCheckout([
        { productModelId: A, quantity: 1 }
      ])
      expect(q.lines).toEqual([])
      expect(q.unavailable).toEqual([A])
    })

    it('modelo que não é visível vai para unavailable e sai de lines', async () => {
      const q = await makeService({ [A]: '10' }).quoteForCheckout([
        { productModelId: A, quantity: 1 },
        { productModelId: B, quantity: 2 }
      ])
      expect(q.lines.map((l) => l.productModelId)).toEqual([A])
      expect(q.unavailable).toEqual([B])
    })

    it('lista vazia devolve lines e unavailable vazios', async () => {
      expect(await makeService({}).quoteForCheckout([])).toEqual({
        lines: [],
        unavailable: []
      })
    })
  })

  describe('currentPrices', () => {
    it('devolve preço de modelo não visível (arquivado)', async () => {
      const prices = await makeService({}, { [A]: '55.5' }).currentPrices([A])
      expect(prices.get(A)).toBe('55.50')
    })

    it('omite ids inexistentes', async () => {
      const prices = await makeService({}, { [A]: '55' }).currentPrices([A, C])
      expect([...prices.keys()]).toEqual([A])
    })
  })
})
