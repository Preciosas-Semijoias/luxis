import type { UUID } from 'crypto'
import { createOrderExportContributor } from '@/modules/customer/application/services/order-export.contributor'

const CUSTOMER = '11111111-1111-4111-8111-111111111111' as UUID

describe('exportação LGPD: orders da própria cliente', () => {
  it('chave "orders", consulta só pelo id da cliente e formata as datas em ISO', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        code: 'ABC234',
        items: [{ name: 'Colar Estrela', quantity: 2, unitPrice: '120.00' }],
        status: 'CONTACTED',
        created_at: new Date('2026-12-01T10:00:00Z'),
        contacted_at: '2026-12-01T11:00:00Z',
        wa_opened_at: null
      }
    ])
    const contributor = createOrderExportContributor({ query })
    expect(contributor.key).toBe('orders')

    const out = (await contributor.contribute(CUSTOMER)) as unknown[]

    expect(query).toHaveBeenCalledTimes(1)
    expect(query.mock.calls[0][1]).toEqual([CUSTOMER])
    expect(out).toEqual([
      {
        code: 'ABC234',
        items: [{ name: 'Colar Estrela', quantity: 2, unitPrice: '120.00' }],
        status: 'CONTACTED',
        createdAt: '2026-12-01T10:00:00.000Z',
        contactedAt: '2026-12-01T11:00:00.000Z',
        waOpenedAt: null
      }
    ])
  })

  it('não traz nada da revendedora (id, nome, WhatsApp, distância) nem da atribuição', async () => {
    const query = jest.fn().mockResolvedValue([])
    await createOrderExportContributor({ query }).contribute(CUSTOMER)
    const sql = String(query.mock.calls[0][0])
    for (const proibido of ['reseller', 'distance', 'assigned_by', 'phone']) {
      expect(sql).not.toContain(proibido)
    }
  })

  it('sem orders devolve lista vazia', async () => {
    const query = jest.fn().mockResolvedValue([])
    expect(
      await createOrderExportContributor({ query }).contribute(CUSTOMER)
    ).toEqual([])
  })
})
