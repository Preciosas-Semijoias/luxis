import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CampaignWindowPreviewDto } from '@/api/model'
import { loadMessages } from '@/lib/i18n/load-messages'
import { campaignFixture } from './fixtures'
import { CampaignWindowDialog } from './campaign-window-dialog'

const h = vi.hoisted(() => ({
  preview: vi.fn(),
  update: vi.fn()
}))
vi.mock(
  '@/components/form/form-date-time-picker',
  () => import('@/components/form/date-time-picker-test-double')
)

vi.mock('@/hooks/use-campaigns', async (orig) => ({
  ...(await orig<typeof import('@/hooks/use-campaigns')>()),
  useCampaignWindowPreview: () => ({ preview: h.preview, isPending: false }),
  useCampaignActions: () => ({ update: h.update })
}))

const messages = await loadMessages('pt')
const offer = (id: string, name: string, kind = 'promotion') => ({
  kind,
  id,
  name,
  startsAt: '2026-12-05T10:00:00.000Z',
  endsAt: '2026-12-26T10:00:00.000Z'
})
const empty: CampaignWindowPreviewDto = {
  shorten: [],
  extendable: [],
  outside: [],
  conflict: null
}

beforeEach(() => {
  h.preview.mockReset().mockResolvedValue(empty)
  h.update.mockReset().mockResolvedValue(campaignFixture())
})

function setup(
  props: Partial<React.ComponentProps<typeof CampaignWindowDialog>> = {}
) {
  const onClose = vi.fn()
  const onApplied = vi.fn()
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <CampaignWindowDialog
        campaign={campaignFixture()}
        open
        onClose={onClose}
        onApplied={onApplied}
        {...props}
      />
    </NextIntlClientProvider>
  )
  return { onClose, onApplied }
}

const seeEffect = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Ver o efeito' }))
  await waitFor(() => expect(h.preview).toHaveBeenCalled())
}
const confirmBtn = () =>
  screen.getByRole('button', { name: 'Confirmar nova janela' })

describe('CampaignWindowDialog', () => {
  it('a confirmação só libera depois de ver o efeito e nada é gravado antes', async () => {
    setup()
    expect(confirmBtn()).toBeDisabled()
    await seeEffect()
    await waitFor(() => expect(confirmBtn()).toBeEnabled())
    expect(h.update).not.toHaveBeenCalled()
  })

  it('lista as que encerram junto, as estendíveis e as que ficam fora', async () => {
    h.preview.mockResolvedValue({
      ...empty,
      shorten: [offer('a', 'Promo A')],
      extendable: [offer('b', 'Promo B'), offer('c', 'Cupom C', 'cart-rule')],
      outside: [offer('d', 'Promo D')]
    })
    setup()
    await seeEffect()
    expect(
      await screen.findByText(/Encerram junto com a campanha \(1\)/)
    ).toBeInTheDocument()
    expect(screen.getByText(/Podem ser estendidas \(2\)/)).toBeInTheDocument()
    expect(
      screen.getByText(/Ficam fora da nova janela \(1\)/)
    ).toBeInTheDocument()
    expect(screen.getByText('Promo A')).toBeInTheDocument()
    expect(screen.getByText('Cupom C')).toBeInTheDocument()
  })

  it('só envia para estender as ofertas marcadas e desliga as marcadas', async () => {
    h.preview.mockResolvedValue({
      ...empty,
      shorten: [offer('a', 'Promo A')],
      extendable: [offer('b', 'Promo B'), offer('c', 'Cupom C', 'cart-rule')]
    })
    const { onClose, onApplied } = setup()
    await seeEffect()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Promo B' }))
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: /Desligar da campanha em vez de encurtar: Promo A/
      })
    )
    fireEvent.click(confirmBtn())
    await waitFor(() => expect(h.update).toHaveBeenCalled())
    const [id, body] = h.update.mock.calls[0]
    expect(id).toBe('c1')
    expect(body.extendOffers).toEqual([{ kind: 'promotion', id: 'b' }])
    expect(body.unlinkOffers).toEqual([{ kind: 'promotion', id: 'a' }])
    expect(typeof body.startsAt).toBe('string')
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onApplied).toHaveBeenCalled()
  })

  it('conflito mostra o nome da campanha e bloqueia a confirmação', async () => {
    h.preview.mockResolvedValue({
      ...empty,
      conflict: { id: 'x', name: 'Black Friday' }
    })
    setup()
    await seeEffect()
    expect(await screen.findByRole('alert')).toHaveTextContent(/Black Friday/)
    expect(confirmBtn()).toBeDisabled()
  })

  it('mudar uma data descarta o efeito calculado', async () => {
    setup()
    await seeEffect()
    await waitFor(() => expect(confirmBtn()).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Fim'), {
      target: { value: '2027-01-10T10:00' }
    })
    expect(confirmBtn()).toBeDisabled()
  })

  it('"Encerrar antes" abre com o fim em agora', () => {
    setup({ endNow: true })
    const end = screen.getByLabelText('Fim') as HTMLInputElement
    const now = new Date()
    expect(end.value.slice(0, 10)).toBe(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    )
    expect(
      screen.getByRole('heading', { name: 'Encerrar antes' })
    ).toBeInTheDocument()
  })

  it('janela inválida (fim antes do início) não deixa ver o efeito', () => {
    setup()
    fireEvent.change(screen.getByLabelText('Fim'), {
      target: { value: '2020-01-01T10:00' }
    })
    expect(screen.getByRole('button', { name: 'Ver o efeito' })).toBeDisabled()
  })
})
