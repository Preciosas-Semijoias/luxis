import type { PromotionDto } from '@/api/model'

/** Promoção de exemplo para os testes (por modelo, preço fixo, já iniciada). */
export const promotionFixture = (
  over: Partial<PromotionDto> = {}
): PromotionDto => ({
  id: 'p1',
  campaignId: null,
  campaignName: null,
  name: 'Natal',
  kind: 'FIXED_PRICE',
  status: 'ACTIVE',
  startsAt: '2026-12-01T10:00:00.000Z',
  endsAt: '2026-12-31T10:00:00.000Z',
  endedAt: null,
  createdAt: '2026-11-30T00:00:00.000Z',
  targets: [
    {
      id: 't1',
      productModelId: 'm1',
      productModelName: 'Brinco Lua',
      categoryId: null,
      categoryName: null,
      basePrice: '240.00',
      value: '160.00',
      unitLimit: 10,
      consumed: 2,
      reserved: 1,
      remaining: 7
    }
  ],
  ...over
})
