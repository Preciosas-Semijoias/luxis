import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { loadMessages } from '@/lib/i18n/load-messages'
import { CampaignOffersPanel } from './campaign-offers-panel'

const h = vi.hoisted(() => ({
  promos: [] as object[],
  rules: [] as object[],
  updateCampaign: vi.fn(),
  updatePromotion: vi.fn(),
  updateRule: vi.fn()
}))

vi.mock('@/hooks/use-promotions', () => ({
  usePromotionsPage: (p: { campaignId?: string }) => ({
    data: {
      items: (h.promos as { campaignId: string | null }[]).filter((x) =>
        p.campaignId ? x.campaignId === p.campaignId : true
      )
    }
  }),
  usePromotionActions: () => ({ update: h.updatePromotion })
}))
vi.mock('@/hooks/use-cart-rules', () => ({
  useCartRulesPage: (p: { campaignId?: string }) => ({
    data: {
      items: (h.rules as { campaignId: string | null }[]).filter((x) =>
        p.campaignId ? x.campaignId === p.campaignId : true
      )
    }
  }),
  useCartRuleActions: () => ({ update: h.updateRule })
}))
vi.mock('@/hooks/use-campaigns', async (orig) => ({
  ...(await orig<typeof import('@/hooks/use-campaigns')>()),
  useCampaignActions: () => ({ update: h.updateCampaign })
}))

const messages = await loadMessages('pt')
const base = {
  startsAt: '2026-12-05T10:00:00.000Z',
  endsAt: '2026-12-20T10:00:00.000Z'
}

beforeEach(() => {
  h.promos = [
    {
      ...base,
      id: 'p1',
      name: 'Promo ligada',
      status: 'ACTIVE',
      campaignId: 'c1'
    },
    {
      ...base,
      id: 'p2',
      name: 'Promo solta',
      status: 'SCHEDULED',
      campaignId: null
    },
    {
      ...base,
      id: 'p3',
      name: 'Promo velha',
      status: 'ENDED',
      campaignId: null
    }
  ]
  h.rules = [
    {
      ...base,
      id: 'r1',
      name: 'Cupom ligado',
      status: 'ACTIVE',
      campaignId: 'c1'
    },
    {
      ...base,
      id: 'r2',
      name: 'Cupom solto',
      status: 'ACTIVE',
      campaignId: null
    }
  ]
  h.updateCampaign.mockReset().mockResolvedValue({})
  h.updatePromotion.mockReset().mockResolvedValue({})
  h.updateRule.mockReset().mockResolvedValue({})
})

const setup = () =>
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <CampaignOffersPanel campaignId="c1" />
    </NextIntlClientProvider>
  )

describe('CampaignOffersPanel', () => {
  it('lista promoções e regras ligadas com o estado', () => {
    setup()
    const list = screen.getByRole('list', { name: 'Ofertas ligadas' })
    expect(list).toHaveTextContent('Promo ligada')
    expect(list).toHaveTextContent('Cupom ligado')
    expect(list).not.toHaveTextContent('Promo solta')
    expect(list.querySelector('[data-status="ACTIVE"]')).not.toBeNull()
  })

  it('desligar chama updateCampaign com unlinkOffers da oferta', async () => {
    setup()
    fireEvent.click(
      screen.getByRole('button', { name: /Desligar: Cupom ligado/ })
    )
    await waitFor(() => expect(h.updateCampaign).toHaveBeenCalled())
    expect(h.updateCampaign).toHaveBeenCalledWith('c1', {
      unlinkOffers: [{ kind: 'cart-rule', id: 'r1' }]
    })
  })

  it('só oferece ligar as agendadas/ativas sem campanha', () => {
    setup()
    const select = screen.getByLabelText(
      'Ligar uma oferta'
    ) as HTMLSelectElement
    const names = [...select.options].map((o) => o.textContent)
    expect(names.some((n) => n?.includes('Promo solta'))).toBe(true)
    expect(names.some((n) => n?.includes('Cupom solto'))).toBe(true)
    expect(names.some((n) => n?.includes('Promo velha'))).toBe(false)
    expect(names.some((n) => n?.includes('Promo ligada'))).toBe(false)
  })

  it('ligar uma promoção e uma regra usa o update de cada uma com campaignId', async () => {
    setup()
    const select = screen.getByLabelText('Ligar uma oferta')
    fireEvent.change(select, { target: { value: 'promotion:p2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))
    await waitFor(() =>
      expect(h.updatePromotion).toHaveBeenCalledWith('p2', { campaignId: 'c1' })
    )
    fireEvent.change(select, { target: { value: 'cart-rule:r2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))
    await waitFor(() =>
      expect(h.updateRule).toHaveBeenCalledWith('r2', { campaignId: 'c1' })
    )
  })

  it('mostra o erro de janela do servidor (OFFER_OUTSIDE_CAMPAIGN_WINDOW)', async () => {
    h.updatePromotion.mockRejectedValue(
      new ApiError('conflito', 409, {
        code: 'OFFER_OUTSIDE_CAMPAIGN_WINDOW',
        message: 'A oferta precisa caber na janela da campanha (01/12 a 26/12).'
      })
    )
    setup()
    fireEvent.change(screen.getByLabelText('Ligar uma oferta'), {
      target: { value: 'promotion:p2' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /caber na janela da campanha/
    )
  })

  it('sem ofertas ligadas mostra o vazio', () => {
    h.promos = []
    h.rules = []
    setup()
    expect(screen.getByText('Nenhuma oferta ligada ainda.')).toBeInTheDocument()
    expect(
      screen.getByText(/Não há promoções ou regras sem campanha/)
    ).toBeInTheDocument()
  })
})
