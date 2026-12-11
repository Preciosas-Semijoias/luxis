import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { loadMessages } from '@/lib/i18n/load-messages'
import { campaignFixture } from './fixtures'
import { CampaignFormDialog } from './campaign-form-dialog'

vi.mock(
  '@/components/form/form-date-time-picker',
  () => import('@/components/form/date-time-picker-test-double')
)

vi.mock('@/hooks/use-campaigns', async (orig) => ({
  ...(await orig<typeof import('@/hooks/use-campaigns')>()),
  useCampaignPalettes: () => ({
    isLoading: false,
    data: [{ key: 'vinho', label: 'Vinho', tokens: {} }]
  })
}))
// Dropzone simplificada: um botão por campo que "solta" uma imagem.
vi.mock('./image-dropzone', () => ({
  ImageDropzone: (p: {
    label: string
    value: unknown
    onChange: (v: unknown) => void
  }) => (
    <button
      type="button"
      data-has-image={p.value ? 'yes' : 'no'}
      onClick={() =>
        p.onChange({
          url: `https://cdn.example/campaigns/3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b.webp`,
          focusX: 10,
          focusY: 90
        })
      }
    >
      {`Soltar ${p.label}`}
    </button>
  )
}))

vi.mock('./campaign-offers-panel', () => ({
  CampaignOffersPanel: ({ campaignId }: { campaignId: string }) => (
    <div data-testid="offers-panel">{campaignId}</div>
  )
}))
vi.mock('./campaign-window-dialog', () => ({
  CampaignWindowDialog: (p: {
    onApplied: (c: unknown) => void
    onClose: () => void
  }) => (
    <button
      type="button"
      onClick={() => {
        p.onApplied({
          ...campaignFixture(),
          startsAt: '2027-01-01T10:00:00.000Z',
          endsAt: '2027-02-01T10:00:00.000Z'
        })
        p.onClose()
      }}
    >
      Aplicar janela (diálogo)
    </button>
  )
}))

const messages = await loadMessages('pt')

// O Radix Slider mede o trilho com ResizeObserver, que o jsdom não tem.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

function setup(
  props: Partial<React.ComponentProps<typeof CampaignFormDialog>> = {}
) {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <CampaignFormDialog
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
        {...props}
      />
    </NextIntlClientProvider>
  )
  return { onSubmit }
}

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: /Criar campanha|Salvar/ }))

function fillBasics() {
  fill(/^Nome/, 'Natal 2026')
  fill(/^Início/, '2026-12-01T10:00')
  fill(/^Fim/, '2026-12-26T10:00')
}

describe('CampaignFormDialog', () => {
  it('TEXT exige o título', async () => {
    const { onSubmit } = setup()
    fillBasics()
    submit()
    expect(
      await screen.findByText('Informe o título do cabeçalho.')
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('TEXT com título envia os valores', async () => {
    const { onSubmit } = setup()
    fillBasics()
    fill(/^Título do cabeçalho/, 'Natal brilhante')
    submit()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: 'Natal 2026',
      headerMode: 'TEXT',
      title: 'Natal brilhante',
      palette: 'padrao'
    })
  })

  it('BANNER exige as duas imagens', async () => {
    const { onSubmit } = setup()
    fillBasics()
    fireEvent.click(screen.getByRole('radio', { name: 'Banner' }))
    submit()
    expect(
      await screen.findAllByText(
        /exige a imagem de desktop e a de celular|duas imagens/i
      )
    ).not.toHaveLength(0)
    expect(onSubmit).not.toHaveBeenCalled()
    // Só uma das imagens não basta.
    fireEvent.click(
      screen.getByRole('button', { name: /Soltar Imagem do desktop/ })
    )
    submit()
    // Dá tempo da validação assíncrona terminar antes de afirmar que não enviou.
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getAllByText(/duas imagens/).length).toBeGreaterThan(0)
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: /Soltar Imagem do celular/ })
    )
    submit()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      headerMode: 'BANNER',
      desktopFocusX: 10,
      desktopFocusY: 90
    })
  })

  it('HERO mostra o lado da imagem e exige a escolha', async () => {
    const { onSubmit } = setup()
    fillBasics()
    expect(screen.queryByRole('radio', { name: 'Esquerda' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Hero' }))
    expect(screen.getByRole('radio', { name: 'Esquerda' })).toBeInTheDocument()
    submit()
    expect(
      await screen.findByText(/Escolha o lado da imagem/)
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Direita' }))
    submit()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      headerMode: 'HERO',
      heroSide: 'RIGHT'
    })
  })

  it('o fim deve vir depois do início', async () => {
    const { onSubmit } = setup()
    fill(/^Nome/, 'X')
    fill(/^Início/, '2026-12-10T10:00')
    fill(/^Fim/, '2026-12-01T10:00')
    fill(/^Título do cabeçalho/, 'X')
    submit()
    expect(await screen.findByText(/depois do início/)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('mostra o erro de sobreposição do servidor com o nome da campanha', async () => {
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError('conflito', 409, {
        message: 'A janela cruza a da campanha "Black Friday".'
      })
    )
    setup({ onSubmit })
    fillBasics()
    fill(/^Título do cabeçalho/, 'Natal')
    submit()
    expect(await screen.findByText(/Black Friday/)).toBeInTheDocument()
  })

  it('edição abre preenchida', () => {
    setup({ campaign: campaignFixture() })
    expect((screen.getByLabelText(/^Nome/) as HTMLInputElement).value).toBe(
      'Natal Preciosas'
    )
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument()
  })

  it('edição: a janela é só leitura com "Alterar janela" e o painel de ofertas aparece', () => {
    setup({ campaign: campaignFixture() })
    expect(screen.queryByLabelText(/^Início/)).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Alterar janela' })
    ).toBeInTheDocument()
    expect(screen.getByTestId('offers-panel')).toHaveTextContent('c1')
  })

  it('criação: janela editável e sem painel de ofertas', () => {
    setup()
    expect(screen.getByLabelText(/^Início/)).toBeInTheDocument()
    expect(screen.queryByTestId('offers-panel')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Alterar janela' })).toBeNull()
  })

  it('Alterar janela abre o diálogo e o resumo passa a mostrar a janela gravada', async () => {
    setup({ campaign: campaignFixture() })
    fireEvent.click(screen.getByRole('button', { name: 'Alterar janela' }))
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Aplicar janela/,
        hidden: true
      })
    )
    await waitFor(() => expect(screen.getByText(/2027/)).toBeInTheDocument())
  })

  it('o previewer reflete o título digitado e trocar o aparelho funciona', () => {
    setup()
    fill(/^Título do cabeçalho/, 'Título novo')
    expect(screen.getByTestId('campaign-preview')).toHaveTextContent(
      'Título novo'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Celular' }))
    expect(
      screen.getByTestId('campaign-preview').getAttribute('data-device')
    ).toBe('mobile')
  })

  it('o previewer alterna entre a página Catálogo (padrão) e a Início', () => {
    setup()
    fill(/^Título do cabeçalho/, 'Natal brilhante')
    expect(screen.getByTestId('catalog-sample')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Catálogo' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Início' }))
    expect(screen.queryByTestId('catalog-sample')).toBeNull()
    expect(screen.getByRole('button', { name: 'Início' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Catálogo' }))
    expect(screen.getByTestId('catalog-sample')).toBeInTheDocument()
  })

  describe('tamanho da imagem no site', () => {
    const sliders = () => screen.queryAllByRole('slider')

    it('TEXT não mostra os controles de altura', () => {
      setup()
      expect(sliders()).toHaveLength(0)
    })

    it('BANNER e HERO mostram um controle por aparelho, com os padrões 420 e 360 px', () => {
      setup()
      fireEvent.click(screen.getByRole('radio', { name: 'Banner' }))
      const [desktop, mobile] = sliders()
      expect(sliders()).toHaveLength(2)
      expect(desktop).toHaveAttribute('aria-valuenow', '420')
      expect(mobile).toHaveAttribute('aria-valuenow', '360')
      expect(desktop).toHaveAttribute('aria-valuemin', '120')
      expect(desktop).toHaveAttribute('aria-valuemax', '900')
      expect(screen.getByText('420 px')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('radio', { name: 'Hero' }))
      expect(sliders()).toHaveLength(2)
    })

    it('mexer no controle muda o valor mostrado, o previewer e o que é enviado', async () => {
      const { onSubmit } = setup()
      fillBasics()
      fireEvent.click(screen.getByRole('radio', { name: 'Banner' }))
      fireEvent.click(
        screen.getByRole('button', { name: /Soltar Imagem do desktop/ })
      )
      fireEvent.click(
        screen.getByRole('button', { name: /Soltar Imagem do celular/ })
      )
      const [desktop] = sliders()
      desktop.focus()
      fireEvent.keyDown(desktop, { key: 'ArrowRight' })
      fireEvent.keyDown(desktop, { key: 'ArrowRight' })
      expect(desktop).toHaveAttribute('aria-valuenow', '440')
      expect(screen.getByText('440 px')).toBeInTheDocument()
      expect(screen.getByTestId('drop-desktopImageUrl').style.height).toBe(
        '440px'
      )
      submit()
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      expect(onSubmit.mock.calls[0][0]).toMatchObject({
        desktopHeight: 440,
        mobileHeight: 360
      })
    })

    it('a imagem do cabeçalho não pede ponto de foco (aparece inteira)', () => {
      setup()
      fireEvent.click(screen.getByRole('radio', { name: 'Banner' }))
      expect(screen.queryByRole('button', { name: /foco/i })).toBeNull()
    })
  })

  describe('desktop largo (preview ao lado)', () => {
    afterEach(() => vi.unstubAllGlobals())
    const wide = () =>
      vi.stubGlobal(
        'matchMedia',
        vi.fn().mockImplementation((query: string) => ({
          matches: query.includes('min-width: 1024px'),
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn()
        }))
      )

    it('o previewer sai da etapa e fica fixo ao lado, atualizando ao digitar', () => {
      wide()
      setup()
      const side = screen.getByTestId('form-side-panel')
      expect(side).toContainElement(screen.getByTestId('campaign-preview'))
      expect(screen.getAllByTestId('campaign-preview')).toHaveLength(1)
      fill(/^Título do cabeçalho/, 'Ao vivo')
      expect(screen.getByTestId('campaign-preview')).toHaveTextContent(
        'Ao vivo'
      )
      fireEvent.click(screen.getByRole('button', { name: 'Celular' }))
      expect(
        screen.getByTestId('campaign-preview').getAttribute('data-device')
      ).toBe('mobile')
    })

    it('abaixo de 1024px o previewer continua como etapa do formulário', () => {
      setup()
      expect(screen.queryByTestId('form-side-panel')).toBeNull()
      expect(screen.getByTestId('campaign-preview')).toBeInTheDocument()
    })
  })
})
