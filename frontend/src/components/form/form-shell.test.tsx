import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FormShell } from './form-shell'
import { FormField } from './form-field'
import { FormInput } from './form-input'
import { FormRow } from './form-section'

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => key
}))

const schema = z.object({
  name: z.string().min(2, 'nome-curto'),
  city: z.string().min(1, 'cidade-obrigatoria'),
  uf: z.string().length(2, 'uf-invalida')
})
type Values = z.infer<typeof schema>

function Harness({
  variant = 'page',
  onSubmit = vi.fn(),
  onClose = vi.fn(),
  wizard,
  sidePanel,
  secondaryAction
}: {
  variant?: 'page' | 'sheet' | 'dialog'
  onSubmit?: (v: Values) => void
  onClose?: () => void
  wizard?: 'auto' | 'always' | 'never'
  sidePanel?: React.ReactNode
  secondaryAction?: { label: string; onSubmit: (v: Values) => unknown }
}) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', city: '', uf: '' }
  })
  return (
    <FormShell
      variant={variant}
      open
      wizard={wizard}
      sidePanel={sidePanel}
      secondaryAction={secondaryAction}
      form={form}
      onSubmit={onSubmit}
      onClose={onClose}
      title="Cadastro"
      submitLabel="Salvar tudo"
      sections={[
        {
          id: 'dados',
          title: 'Dados',
          fields: ['name'],
          content: (
            <FormField
              control={form.control}
              name="name"
              label="Nome"
              render={({ field }) => <FormInput {...field} />}
            />
          ),
          summary: <span>resumo-dados</span>
        },
        {
          id: 'endereco',
          title: 'Endereço',
          fields: ['city', 'uf'],
          content: (
            <FormRow>
              <FormField
                control={form.control}
                name="city"
                label="Cidade"
                render={({ field }) => <FormInput {...field} />}
              />
              <FormField
                control={form.control}
                name="uf"
                label="UF"
                render={({ field }) => <FormInput {...field} />}
              />
            </FormRow>
          ),
          summary: <span>resumo-endereco</span>
        }
      ]}
    />
  )
}

function setViewport(mobile: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: mobile,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  )
}

/** `wide`: ≥1024px; `narrow`: desktop estreito (768–1023px); `mobile`: <768px. */
function setWidth(kind: 'wide' | 'narrow' | 'mobile') {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('max-width')
        ? kind === 'mobile'
        : kind === 'wide' && query.includes('min-width: 1024px'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  )
}

const textbox = (name: RegExp) => screen.getByRole('textbox', { name })
const type = (name: RegExp, value: string) =>
  fireEvent.change(textbox(name), { target: { value } })

describe('FormShell', () => {
  beforeEach(() => {
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('desktop (seções)', () => {
    beforeEach(() => setViewport(false))

    it('mostra todas as seções e os pares lado a lado', () => {
      render(<Harness />)
      expect(screen.getByText('Dados')).toBeInTheDocument()
      expect(screen.getByText('Endereço')).toBeInTheDocument()
      expect(textbox(/Cidade/)).toBeVisible()
      expect(
        document
          .querySelector('[data-slot=form-row]')
          ?.getAttribute('data-columns')
      ).toBe('2')
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    })

    it('Enter num campo envia; com erro não envia e foca o primeiro', async () => {
      const onSubmit = vi.fn()
      render(<Harness onSubmit={onSubmit} />)
      fireEvent.submit(textbox(/Nome/))
      expect(await screen.findByText('nome-curto')).toBeInTheDocument()
      expect(onSubmit).not.toHaveBeenCalled()
      await waitFor(() => expect(textbox(/Nome/)).toHaveFocus())

      type(/Nome/, 'Ana')
      type(/Cidade/, 'Campinas')
      type(/UF/, 'SP')
      fireEvent.submit(textbox(/UF/))
      await waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith({
          name: 'Ana',
          city: 'Campinas',
          uf: 'SP'
        })
      )
    })
  })

  describe('ação secundária', () => {
    beforeEach(() => setViewport(false))

    it('ação secundária valida e envia os valores', async () => {
      const onSubmit = vi.fn()
      const secondary = vi.fn()
      render(
        <Harness
          variant="sheet"
          onSubmit={onSubmit}
          secondaryAction={{
            label: 'Salvar e criar outro',
            onSubmit: secondary
          }}
        />
      )
      const button = screen.getByRole('button', {
        name: 'Salvar e criar outro'
      })
      fireEvent.click(button)
      expect(await screen.findByText('nome-curto')).toBeInTheDocument()
      expect(secondary).not.toHaveBeenCalled()

      type(/Nome/, 'Ana')
      type(/Cidade/, 'Campinas')
      type(/UF/, 'SP')
      fireEvent.click(button)
      await waitFor(() => expect(secondary).toHaveBeenCalledTimes(1))
      expect(secondary).toHaveBeenCalledWith({
        name: 'Ana',
        city: 'Campinas',
        uf: 'SP'
      })
      expect(onSubmit).not.toHaveBeenCalled()
    })

    it('sem secondaryAction o rodapé não muda', () => {
      render(<Harness />)
      expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
        'cancel',
        'Salvar tudo'
      ])
    })

    it('no passo a passo só aparece na revisão', () => {
      setViewport(true)
      render(
        <Harness secondaryAction={{ label: 'Outro', onSubmit: vi.fn() }} />
      )
      expect(screen.queryByRole('button', { name: 'Outro' })).toBeNull()
    })
  })

  describe('mobile (passo a passo)', () => {
    beforeEach(() => setViewport(true))

    it('não avança com passo inválido e foca o erro', async () => {
      render(<Harness />)
      expect(screen.getByRole('navigation')).toBeInTheDocument()
      // Só o primeiro passo está visível
      expect(textbox(/Nome/)).toBeVisible()
      expect(screen.queryByRole('textbox', { name: /Cidade/ })).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: /continue/ }))
      expect(await screen.findByText('nome-curto')).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: /Cidade/ })).toBeNull()
      await waitFor(() => expect(textbox(/Nome/)).toHaveFocus())
    })

    it('navega, preserva o progresso, revisa e envia', async () => {
      const onSubmit = vi.fn()
      render(<Harness onSubmit={onSubmit} />)
      type(/Nome/, 'Ana')
      fireEvent.click(screen.getByRole('button', { name: /continue/ }))
      await waitFor(() => expect(textbox(/Cidade/)).toBeVisible())

      // Uma coluna no mobile
      expect(
        document
          .querySelector('[data-slot=form-row]')
          ?.getAttribute('data-columns')
      ).toBe('1')

      // Voltar mantém o que foi digitado
      fireEvent.click(screen.getByRole('button', { name: /back/ }))
      await waitFor(() => expect(textbox(/Nome/)).toHaveValue('Ana'))
      fireEvent.click(screen.getByRole('button', { name: /continue/ }))
      await waitFor(() => expect(textbox(/Cidade/)).toBeVisible())

      type(/Cidade/, 'Campinas')
      type(/UF/, 'SP')
      fireEvent.click(screen.getByRole('button', { name: /continue/ }))

      // Revisão com resumo e "Editar" por seção
      expect(await screen.findByText('reviewTitle')).toBeInTheDocument()
      expect(screen.getByText('resumo-dados')).toBeInTheDocument()
      expect(screen.getByText('resumo-endereco')).toBeInTheDocument()
      expect(onSubmit).not.toHaveBeenCalled()

      fireEvent.click(screen.getAllByRole('button', { name: 'editSection' })[0])
      await waitFor(() => expect(textbox(/Nome/)).toBeVisible())
      // Indicador permite voltar direto para a revisão já alcançada
      fireEvent.click(screen.getByRole('button', { name: /review/ }))
      expect(await screen.findByText('reviewTitle')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Salvar tudo' }))
      await waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith({
          name: 'Ana',
          city: 'Campinas',
          uf: 'SP'
        })
      )
    })

    it('wizard="never" mostra tudo mesmo no mobile, em uma coluna', () => {
      render(<Harness wizard="never" />)
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
      expect(textbox(/Cidade/)).toBeVisible()
      expect(
        document
          .querySelector('[data-slot=form-row]')
          ?.getAttribute('data-columns')
      ).toBe('1')
    })
  })

  describe('confirmação de descarte (sheet)', () => {
    beforeEach(() => setViewport(false))

    it('fecha direto quando nada mudou', () => {
      const onClose = vi.fn()
      render(<Harness variant="sheet" onClose={onClose} />)
      fireEvent.keyDown(textbox(/Nome/), { key: 'Escape' })
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('Esc com alterações pergunta antes de descartar', async () => {
      const onClose = vi.fn()
      render(<Harness variant="sheet" onClose={onClose} />)
      type(/Nome/, 'Ana')
      fireEvent.keyDown(textbox(/Nome/), { key: 'Escape' })
      expect(await screen.findByText('discardTitle')).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'keepEditing' }))
      await waitFor(() =>
        expect(screen.queryByText('discardTitle')).not.toBeInTheDocument()
      )
      expect(textbox(/Nome/)).toHaveValue('Ana')

      fireEvent.click(screen.getByRole('button', { name: 'close' }))
      fireEvent.click(await screen.findByRole('button', { name: 'discard' }))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('Cancelar também passa pela confirmação', async () => {
      const onClose = vi.fn()
      render(<Harness variant="sheet" onClose={onClose} />)
      type(/Cidade/, 'Campinas')
      fireEvent.click(screen.getByRole('button', { name: 'cancel' }))
      expect(await screen.findByText('discardTitle')).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('sidePanel (preview ao lado, só no sheet largo)', () => {
    const panel = <div data-testid="lado">preview ao vivo</div>

    it('aparece ao lado do formulário no desktop largo', () => {
      setWidth('wide')
      render(<Harness variant="sheet" sidePanel={panel} />)
      expect(screen.getByTestId('lado')).toBeInTheDocument()
      expect(textbox(/Nome/)).toBeInTheDocument()
    })

    it.each(['narrow', 'mobile'] as const)('some em %s', (kind) => {
      setWidth(kind)
      render(<Harness variant="sheet" sidePanel={panel} />)
      expect(screen.queryByTestId('lado')).toBeNull()
    })

    it('não aparece fora do sheet', () => {
      setWidth('wide')
      render(<Harness variant="page" sidePanel={panel} />)
      expect(screen.queryByTestId('lado')).toBeNull()
    })
  })
})
