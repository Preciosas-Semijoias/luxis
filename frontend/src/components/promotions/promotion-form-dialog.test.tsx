import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { loadMessages } from '@/lib/i18n/load-messages'
import { promotionFixture } from './fixtures'
import { PromotionFormDialog } from './promotion-form-dialog'

const campaignsH = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock(
  '@/components/form/form-date-time-picker',
  () => import('@/components/form/date-time-picker-test-double')
)

vi.mock('@/hooks/use-campaigns', () => ({
  useCampaignsPage: () => ({ data: { items: campaignsH.items } })
}))

vi.mock('@/hooks/use-product-models', () => ({
  useGetModels: () => ({
    data: [
      {
        id: 'm1',
        name: { value: 'Brinco Lua' },
        categoryId: 'c1',
        suggestedPrice: { value: '240.00' },
        status: 'ACTIVE'
      }
    ],
    isLoading: false
  })
}))
vi.mock('@/hooks/use-categories', () => ({
  useGetCategories: () => ({
    data: [{ id: 'c1', name: { value: 'Brincos' }, status: 'ACTIVE' }],
    isLoading: false
  })
}))

const messages = await loadMessages('pt')

const scheduled = () =>
  promotionFixture({
    status: 'SCHEDULED',
    startsAt: '2099-01-10T10:00:00.000Z',
    endsAt: '2099-01-20T10:00:00.000Z'
  })

function setup(
  props: Partial<React.ComponentProps<typeof PromotionFormDialog>> = {}
) {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <PromotionFormDialog
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
        {...props}
      />
    </NextIntlClientProvider>
  )
  return { onSubmit }
}

const radio = (name: string) => screen.getByRole('radio', { name })

describe('PromotionFormDialog', () => {
  it('trocar o alvo mostra/esconde preço fixo e limite conforme a regra', () => {
    setup({ promotion: scheduled() })
    // modelo: preço fixo e limite
    expect(screen.getByLabelText(/Preço fixo \(R\$\)/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Limite de unidades/)).toBeInTheDocument()
    expect(radio('Preço fixo')).toBeInTheDocument()
    // categoria: só percentual e sem limite
    fireEvent.click(radio('Categoria'))
    expect(screen.queryByLabelText(/Limite de unidades/)).toBeNull()
    expect(screen.queryByLabelText(/Preço fixo \(R\$\)/)).toBeNull()
    expect(screen.getByLabelText(/Desconto \(%\)/)).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Preço fixo' })).toBeNull()
    // catálogo todo: mesma regra
    fireEvent.click(radio('Catálogo todo'))
    expect(screen.queryByLabelText(/Limite de unidades/)).toBeNull()
    expect(screen.getByLabelText(/Desconto \(%\)/)).toBeInTheDocument()
  })

  it('prévia do preço final de um modelo escolhido, da regra do servidor', () => {
    setup({ promotion: scheduled() })
    const preview = screen.getByTestId('price-preview')
    expect(preview.textContent).toMatch(/240,00/)
    expect(preview.textContent).toMatch(/160,00/)
    fireEvent.change(screen.getByLabelText(/Preço fixo \(R\$\)/), {
      target: { value: '300' }
    })
    expect(screen.getByTestId('price-preview')).toHaveTextContent(/sem efeito/i)
  })

  it('percentual: desconto arredondado para baixo na prévia', () => {
    setup({
      promotion: promotionFixture({
        ...scheduled(),
        kind: 'PERCENT_OFF',
        targets: [
          { ...scheduled().targets[0], value: '33.33', basePrice: '100.00' }
        ]
      })
    })
    expect(screen.getByTestId('price-preview').textContent).toMatch(/160,01/)
  })

  it('percentual de 100 é recusado no formulário, 99,99 passa', async () => {
    const { onSubmit } = setup({
      promotion: promotionFixture({
        ...scheduled(),
        kind: 'PERCENT_OFF',
        targets: [
          { ...scheduled().targets[0], value: '100', basePrice: '100.00' }
        ]
      })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText(
        'O desconto deve ser maior que 0 e menor que 100.'
      )
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Desconto/), {
      target: { value: '99.99' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
  })

  it('erro 400 do servidor aparece no formulário', async () => {
    const { onSubmit } = setup({ promotion: scheduled() })
    onSubmit.mockRejectedValueOnce(
      new ApiError('Bad Request', 400, {
        message: 'O preço fixo deve ser menor que o preço atual do modelo.'
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText(
        'O preço fixo deve ser menor que o preço atual do modelo.'
      )
    ).toBeInTheDocument()
  })

  it('envia os valores validados', async () => {
    const { onSubmit } = setup({ promotion: scheduled() })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].name).toBe('Natal')
  })

  it('promoção iniciada trava alvo e valor, mostra o aviso e mantém limite e fim', () => {
    setup({ promotion: promotionFixture() })
    expect(screen.getByText(/Promoção já iniciada/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Preço fixo \(R\$\)/)).toBeDisabled()
    expect(screen.getByLabelText(/Limite de unidades/)).toBeEnabled()
    expect(screen.getByLabelText(/^Nome/)).toBeEnabled()
    expect(screen.getByLabelText(/^Fim/)).toBeEnabled()
    expect(screen.getByLabelText(/^Início/)).toBeDisabled()
    expect(radio('Categoria')).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Adicionar alvo/ })).toBeNull()
  })

  it('encerrada à mão só aceita o nome', () => {
    setup({
      promotion: promotionFixture({
        status: 'ENDED',
        endedAt: '2026-12-05T00:00:00Z'
      })
    })
    expect(screen.getByText(/Promoção encerrada/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nome/)).toBeEnabled()
    expect(screen.getByLabelText(/^Fim/)).toBeDisabled()
    expect(screen.getByLabelText(/Limite de unidades/)).toBeDisabled()
  })

  it('rascunho de duplicata abre preenchido e sem datas, e salva como nova', async () => {
    const { onSubmit } = setup({
      draft: {
        name: 'Natal (cópia)',
        kind: 'FIXED_PRICE',
        startsAt: null,
        endsAt: null,
        targets: [
          {
            productModelId: 'm1',
            categoryId: null,
            value: '160.00',
            unitLimit: null
          }
        ]
      }
    })
    expect(screen.getByLabelText(/^Nome/)).toHaveValue('Natal (cópia)')
    expect(screen.getByLabelText(/^Início/)).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Criar promoção' }))
    // datas vazias: o formulário pede antes de enviar
    expect(await screen.findAllByText(/Informe/)).not.toHaveLength(0)
    expect(onSubmit).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText(/^Início/)).toBeInTheDocument()
  })
  const CAMPAIGNS = [
    {
      id: 'c-ativa',
      name: 'Natal Preciosas',
      status: 'ACTIVE',
      archived: false,
      startsAt: '2099-12-01T10:00:00.000Z',
      endsAt: '2099-12-26T10:00:00.000Z'
    },
    {
      id: 'c-agendada',
      name: 'Páscoa',
      status: 'SCHEDULED',
      archived: false,
      startsAt: '2100-03-20T10:00:00.000Z',
      endsAt: '2100-04-05T10:00:00.000Z'
    },
    {
      id: 'c-velha',
      name: 'Black Friday antiga',
      status: 'ENDED',
      archived: false,
      startsAt: '2020-11-20T10:00:00.000Z',
      endsAt: '2020-11-30T10:00:00.000Z'
    },
    {
      id: 'c-arquivada',
      name: 'Arquivada X',
      status: 'SCHEDULED',
      archived: true,
      startsAt: '2100-05-01T10:00:00.000Z',
      endsAt: '2100-05-10T10:00:00.000Z'
    }
  ]

  describe('campanha', () => {
    beforeEach(() => {
      campaignsH.items = CAMPAIGNS
    })
    afterEach(() => {
      campaignsH.items = []
    })

    it('lista só campanhas agendadas/ativas (não as encerradas nem arquivadas)', () => {
      setup({ promotion: scheduled() })
      const select = screen.getByLabelText(/^Campanha/) as HTMLSelectElement
      const names = [...select.options].map((o) => o.textContent ?? '')
      expect(names[0]).toBe('Sem campanha')
      expect(names.some((n) => n.includes('Natal Preciosas'))).toBe(true)
      expect(names.some((n) => n.includes('Páscoa'))).toBe(true)
      expect(names.some((n) => n.includes('Black Friday antiga'))).toBe(false)
      expect(names.some((n) => n.includes('Arquivada X'))).toBe(false)
    })

    it('escolher a campanha ajusta as datas fora da janela e envia o campaignId', async () => {
      const { onSubmit } = setup({ promotion: scheduled() })
      fireEvent.change(screen.getByLabelText(/^Campanha/), {
        target: { value: 'c-ativa' }
      })
      expect(
        (screen.getByLabelText(/^Início/) as HTMLInputElement).value
      ).toMatch(/^2099-12-01T/)
      expect((screen.getByLabelText(/^Fim/) as HTMLInputElement).value).toMatch(
        /^2099-12-26T/
      )
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      expect(onSubmit.mock.calls[0][0].campaignId).toBe('c-ativa')
    })

    it('datas já dentro da janela ficam como estão', () => {
      setup({
        promotion: promotionFixture({
          status: 'SCHEDULED',
          startsAt: '2099-12-05T10:00:00.000Z',
          endsAt: '2099-12-10T10:00:00.000Z'
        })
      })
      const before = (screen.getByLabelText(/^Início/) as HTMLInputElement)
        .value
      fireEvent.change(screen.getByLabelText(/^Campanha/), {
        target: { value: 'c-ativa' }
      })
      expect((screen.getByLabelText(/^Início/) as HTMLInputElement).value).toBe(
        before
      )
    })

    it('sem campanha envia campaignId vazio (tudo como hoje)', async () => {
      const { onSubmit } = setup({ promotion: scheduled() })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      expect(onSubmit.mock.calls[0][0].campaignId).toBe('')
    })

    it('mostra o erro de janela do servidor (OFFER_OUTSIDE_CAMPAIGN_WINDOW)', async () => {
      const { onSubmit } = setup({ promotion: scheduled() })
      onSubmit.mockRejectedValueOnce(
        new ApiError('Conflict', 409, {
          code: 'OFFER_OUTSIDE_CAMPAIGN_WINDOW',
          message:
            'A oferta precisa caber na janela da campanha "Natal Preciosas".'
        })
      )
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      expect(
        await screen.findByText(/caber na janela da campanha "Natal Preciosas"/)
      ).toBeInTheDocument()
    })

    it('a campanha já ligada aparece mesmo se já encerrou; encerrada à mão trava o campo', () => {
      setup({
        promotion: promotionFixture({
          status: 'ENDED',
          endedAt: '2026-12-05T00:00:00Z',
          campaignId: 'c-velha',
          campaignName: 'Black Friday antiga'
        })
      })
      const select = screen.getByLabelText(/^Campanha/) as HTMLSelectElement
      expect(select.value).toBe('c-velha')
      expect(select).toBeDisabled()
    })
  })
})
