import type { CartRuleDto } from '@/api/model'

/** Regra de exemplo para os testes (10% no pedido, cupom, já iniciada). */
export const cartRuleFixture = (
  over: Partial<CartRuleDto> = {}
): CartRuleDto => ({
  id: 'r1',
  campaignId: null,
  campaignName: null,
  name: 'Natal 10%',
  kind: 'ORDER_DISCOUNT',
  code: 'NATAL10',
  status: 'ACTIVE',
  startsAt: '2026-12-01T10:00:00.000Z',
  endsAt: '2026-12-31T10:00:00.000Z',
  endedAt: null,
  createdAt: '2026-11-30T00:00:00.000Z',
  scope: { all: true, models: [], categories: [] },
  excludePromoted: false,
  stackable: true,
  priority: 100,
  maxUses: 50,
  perCustomerUses: 1,
  firstPurchaseOnly: false,
  minOrderTotal: '100.00',
  minItems: null,
  params: { discountKind: 'PERCENT', value: '10.00' },
  customerIds: [],
  usage: { consumed: 4, reserved: 1, remaining: 45, perCustomer: 1 },
  ...over
})
