import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { loadMessages } from '@/lib/i18n/load-messages'
import { cartRuleFixture } from './fixtures'
import { CartRuleFormDialog } from './cart-rule-form-dialog'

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
vi.mock('@/hooks/use-customers', () => ({
  useGetCustomers: () => ({
    data: [{ id: 'u1', name: { value: 'Maria Souza' } }],
    isLoading: false
  })
}))

// jsdom não tem ResizeObserver (o Radix usa nos checkboxes).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const messages = await loadMessages('pt')
const scheduled = () =>
  cartRuleFixture({
    status: 'SCHEDULED',
    startsAt: '2099-01-10T10:00:00.000Z',
    endsAt: '2099-01-20T10:00:00.000Z'
  })

function setup(
  props: Partial<React.ComponentProps<typeof CartRuleFormDialog>> = {}
) {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <CartRuleFormDialog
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

describe('CartRuleFormDialog', () => {
  it('desconto no pedido mostra só os campos do tipo', () => {
    setup()
    expect(screen.getByLabelText(/^Desconto \(%\)/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Teto do desconto/)).toBeInTheDocument()
    expect(radio('Por peças')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Compre \(X\)/)).toBeNull()
    expect(screen.queryByLabelText(/Preço do combo/)).toBeNull()
    fireEvent.click(radio('Valor em reais'))
    expect(screen.getByLabelText(/^Desconto \(R\$\)/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Teto do desconto/)).toBeNull()
  })

  it('compre X leve Y e combo trocam os campos', () => {
    setup()
    fireEvent.click(radio('Compre X leve Y'))
    expect(screen.getByLabelText(/Compre \(X\)/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Leve \(Y\)/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Desconto nas peças levadas/)).toHaveValue(
      '100'
    )
    expect(screen.queryByLabelText(/^Desconto \(%\)/)).toBeNull()
    fireEvent.click(radio('Combo'))
    expect(screen.getByLabelText(/Preço do combo/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Adicionar peça ao combo/ })
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/Compre \(X\)/)).toBeNull()
  })

  it('tem os campos comuns: código, prioridade, limites, mínimos e primeira compra', () => {
    setup()
    for (const label of [
      /^Código/,
      /Prioridade/,
      /Limite de usos/,
      /Limite por cliente/,
      /Valor mínimo do pedido/,
      /Mínimo de peças/
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument()
    }
    expect(
      screen.getByRole('checkbox', { name: /Só na primeira compra/ })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('checkbox', { name: /Soma com outras regras/ })
    ).toBeInTheDocument()
  })

  it('nova regra: ao digitar o código, o limite por cliente vira 1; sem código volta a vazio; o que a pessoa digitou não é trocado', () => {
    setup()
    const code = screen.getByLabelText(/^Código/)
    const per = screen.getByLabelText(/Limite por cliente/) as HTMLInputElement
    expect(per.value).toBe('')
    fireEvent.change(code, { target: { value: 'natal10' } })
    expect(per.value).toBe('1')
    fireEvent.change(code, { target: { value: '' } })
    expect(per.value).toBe('')
    // limite digitado pela pessoa fica
    fireEvent.change(per, { target: { value: '3' } })
    fireEvent.change(code, { target: { value: 'natal10' } })
    expect(per.value).toBe('3')
  })

  it('percentual de 100 é recusado, 99,99 passa', async () => {
    const { onSubmit } = setup({
      rule: {
        ...scheduled(),
        params: { discountKind: 'PERCENT', value: '100' }
      }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText(
        'O desconto deve ser maior que 0 e menor que 100.'
      )
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/^Desconto \(%\)/), {
      target: { value: '99.99' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
  })

  it('faixas com mínimo que não cresce são recusadas', async () => {
    const { onSubmit } = setup({
      rule: {
        ...scheduled(),
        params: {
          discountKind: 'PERCENT',
          value: '5',
          tiers: [
            { by: 'ITEMS', min: '4', value: '10' },
            { by: 'ITEMS', min: '2', value: '15' }
          ]
        }
      }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText(/mínimo das faixas deve crescer/i)
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('prévia aproximada do carrinho de exemplo', () => {
    setup({
      rule: {
        ...scheduled(),
        params: { discountKind: 'PERCENT', value: '10' },
        minOrderTotal: null
      }
    })
    const preview = screen.getByTestId('rule-preview')
    expect(preview).toHaveTextContent(/Prévia aproximada/)
    fireEvent.change(screen.getByLabelText(/Preço da peça 1/), {
      target: { value: '200' }
    })
    fireEvent.change(screen.getByLabelText(/Quantidade da peça 1/), {
      target: { value: '2' }
    })
    expect(screen.getByTestId('rule-preview').textContent).toMatch(/40,00/)
    expect(screen.getByTestId('rule-preview').textContent).toMatch(/360,00/)
  })

  it('erro 400 e 409 do servidor aparecem no formulário', async () => {
    const { onSubmit } = setup({ rule: scheduled() })
    onSubmit.mockRejectedValueOnce(
      new ApiError('Bad Request', 400, {
        message: 'O código deve ter de 3 a 32 caracteres.'
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText('O código deve ter de 3 a 32 caracteres.')
    ).toBeInTheDocument()
    onSubmit.mockRejectedValueOnce(
      new ApiError('Conflict', 409, {
        message: 'Já existe uma regra com este código.'
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText('Já existe uma regra com este código.')
    ).toBeInTheDocument()
  })

  it('regra iniciada trava tudo menos nome, fim e aumento dos limites', () => {
    setup({ rule: cartRuleFixture() })
    expect(screen.getByText(/Regra já iniciada/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nome/)).toBeEnabled()
    expect(screen.getByLabelText(/^Fim/)).toBeEnabled()
    expect(screen.getByLabelText(/Limite de usos/)).toBeEnabled()
    expect(screen.getByLabelText(/Limite por cliente/)).toBeEnabled()
    expect(screen.getByLabelText(/^Início/)).toBeDisabled()
    expect(screen.getByLabelText(/^Código/)).toBeDisabled()
    expect(screen.getByLabelText(/^Desconto \(%\)/)).toBeDisabled()
    expect(screen.getByLabelText(/Prioridade/)).toBeDisabled()
    expect(radio('Combo')).toBeDisabled()
  })

  it('o limite de usos de regra iniciada não pode diminuir', async () => {
    const { onSubmit } = setup({ rule: cartRuleFixture() })
    fireEvent.change(screen.getByLabelText(/Limite de usos/), {
      target: { value: '10' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByText(/só pode aumentar \(hoje é 50\)/)
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('encerrada à mão só aceita o nome', () => {
    setup({
      rule: cartRuleFixture({
        status: 'ENDED',
        endedAt: '2026-12-05T00:00:00Z'
      })
    })
    expect(screen.getByText(/Regra encerrada/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nome/)).toBeEnabled()
    expect(screen.getByLabelText(/^Fim/)).toBeDisabled()
    expect(screen.getByLabelText(/Limite de usos/)).toBeDisabled()
  })

  it('rascunho de duplicata abre preenchido, sem datas, e pede as datas', async () => {
    const { onSubmit } = setup({
      draft: {
        name: 'Natal 10% (cópia)',
        kind: 'BUY_X_GET_Y',
        code: null,
        startsAt: null,
        endsAt: null,
        scope: { all: true },
        excludePromoted: false,
        stackable: true,
        priority: 100,
        maxUses: null,
        perCustomerUses: null,
        firstPurchaseOnly: false,
        minOrderTotal: null,
        minItems: null,
        params: { buy: 3, get: 1, percentOff: '100.00' },
        customerIds: []
      }
    })
    expect(screen.getByLabelText(/^Nome/)).toHaveValue('Natal 10% (cópia)')
    expect(screen.getByLabelText(/Compre \(X\)/)).toHaveValue(3)
    expect(screen.getByLabelText(/^Início/)).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Criar regra' }))
    expect(await screen.findAllByText(/Informe/)).not.toHaveLength(0)
    expect(onSubmit).not.toHaveBeenCalled()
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

    it('escolher a campanha ajusta as datas e envia o campaignId', async () => {
      const { onSubmit } = setup({ rule: scheduled() })
      const select = screen.getByLabelText(/^Campanha/) as HTMLSelectElement
      const names = [...select.options].map((o) => o.textContent ?? '')
      expect(names.some((n) => n.includes('Black Friday antiga'))).toBe(false)
      fireEvent.change(select, { target: { value: 'c-agendada' } })
      expect(
        (screen.getByLabelText(/^Início/) as HTMLInputElement).value
      ).toMatch(/^2100-03-20T/)
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      expect(onSubmit.mock.calls[0][0].campaignId).toBe('c-agendada')
    })

    it('mostra o erro de janela do servidor', async () => {
      const { onSubmit } = setup({ rule: scheduled() })
      onSubmit.mockRejectedValueOnce(
        new ApiError('Conflict', 409, {
          code: 'OFFER_OUTSIDE_CAMPAIGN_WINDOW',
          message:
            'A oferta precisa caber na janela da campanha "Natal Preciosas".'
        })
      )
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      expect(
        await screen.findByText(/caber na janela da campanha/)
      ).toBeInTheDocument()
    })

    it('sem campanha envia campaignId vazio', async () => {
      const { onSubmit } = setup({ rule: scheduled() })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      expect(onSubmit.mock.calls[0][0].campaignId).toBe('')
    })
  })
})
