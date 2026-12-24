import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { siteResellerCatalogUrl } from '@/lib/catalog-page'
import { loadMessages } from '@/lib/i18n/load-messages'
import { useAuthStore } from '@/stores/use-auth-store'
import { ShareCatalogButton } from './share-catalog-button'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const messages = await loadMessages('pt')
const OLD = 'abcdefghjkmn'
const NEW = 'pqrstuvwxyz2'
const oldUrl = `http://localhost:3002/r/${OLD}`
const newUrl = `http://localhost:3002/r/${NEW}`

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

/** Backend de mentira atrás do mutador real: uma resposta por método. */
function backend(initial: string | null, rotate?: () => Response) {
  let code = initial
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      const method = options.method ?? 'GET'
      expect(url).toBe('/api/backend/users/me/catalog-link')
      calls.push(method)
      if (method === 'POST') {
        if (rotate) return rotate()
        code = NEW
      }
      if (method === 'DELETE') code = null
      return json({ code })
    })
  )
  return { calls, writes: () => calls.filter((m) => m !== 'GET') }
}

function setup(role = 'RESELLER') {
  useAuthStore.setState({ user: { id: 'u1', role } as never })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="pt" messages={messages as never}>
        <ShareCatalogButton />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))
const open = () => click('Compartilhar catálogo')

describe('ShareCatalogButton', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  it('no celular fica só o ícone, com o nome acessível', () => {
    backend(null)
    setup()
    const button = screen.getByRole('button', { name: 'Compartilhar catálogo' })
    expect(button).toHaveAttribute('aria-label', 'Compartilhar catálogo')
    expect(screen.getByText('Compartilhar catálogo')).toHaveClass(
      'hidden',
      'sm:inline'
    )
  })

  it('sem link mostra o aviso e ativa', async () => {
    const { writes } = backend(null)
    setup()
    open()
    expect(
      await screen.findByText(
        'Quem tiver o link verá seu primeiro nome e as peças que estão com você.'
      )
    ).toBeInTheDocument()
    click('Ativar link')
    expect(await screen.findByDisplayValue(newUrl)).toBeInTheDocument()
    expect(writes()).toEqual(['POST'])
  })

  it('com link mostra a URL do site e copia', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    backend(OLD)
    setup()
    open()
    expect(await screen.findByDisplayValue(oldUrl)).toBeInTheDocument()
    click('Copiar')
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(oldUrl))
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Link copiado.')
    )
  })

  it('gerar novo e desativar pedem confirmação e atualizam', async () => {
    const { writes } = backend(OLD)
    setup()
    open()
    await screen.findByDisplayValue(oldUrl)

    click('Gerar novo link')
    expect(
      screen.getByText(
        'O link atual deixa de funcionar para quem já o recebeu.'
      )
    ).toBeInTheDocument()
    expect(writes()).toEqual([])
    click('Gerar novo')
    expect(await screen.findByDisplayValue(newUrl)).toBeInTheDocument()

    click('Desativar')
    expect(writes()).toEqual(['POST'])
    click('Desativar link')
    expect(
      await screen.findByRole('button', { name: 'Ativar link' })
    ).toBeInTheDocument()
    expect(screen.queryByDisplayValue(newUrl)).toBeNull()
    expect(writes()).toEqual(['POST', 'DELETE'])
  })

  it('PHONE_REQUIRED mostra a orientação', async () => {
    backend(null, () =>
      json({ statusCode: 409, error: 'PHONE_REQUIRED', message: 'x' }, 409)
    )
    setup()
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Ativar link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cadastre um telefone com WhatsApp para ativar o link.'
    )
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('admin não vê o botão', () => {
    const { calls } = backend(OLD)
    setup('ADMIN')
    expect(
      screen.queryByRole('button', { name: 'Compartilhar catálogo' })
    ).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('siteResellerCatalogUrl', () => {
  it('normaliza a base como siteCatalogUrl', () => {
    expect(siteResellerCatalogUrl(OLD, ' https://site.com.br// ')).toBe(
      `https://site.com.br/r/${OLD}`
    )
    expect(siteResellerCatalogUrl(OLD, 'site.com.br')).toBe(oldUrl)
  })
})
