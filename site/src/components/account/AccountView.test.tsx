// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { AccountView } from './AccountView'

const nav = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() })
}))

const session = vi.hoisted(() => ({ setStatus: vi.fn() }))
vi.mock('./SessionProvider', () => ({
  useSession: () => ({ status: 'authenticated', setStatus: session.setStatus })
}))

const api = vi.hoisted(() => ({
  getMe: vi.fn(),
  updateMe: vi.fn(),
  exportMe: vi.fn(),
  deleteMe: vi.fn(),
  logout: vi.fn()
}))
vi.mock('@/lib/account-api', () => api)

const res = (status: number, data: unknown = null) => ({
  ok: status >= 200 && status < 300,
  status,
  data,
  error: null,
  network: false
})

const me = {
  email: 'ana@exemplo.com',
  name: 'Ana Souza',
  phone: '(11) 98765-4321',
  cep: '01310-100',
  cpfMask: '***.***.***-25',
  status: 'ACTIVE',
  marketingConsent: true,
  termsAcceptedAt: '2026-12-01T12:00:00.000Z',
  hasProfile: true
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
  nav.replace.mockReset()
  session.setStatus.mockReset()
  api.getMe.mockResolvedValue(res(200, me))
})
afterEach(cleanup)

describe('AccountView', () => {
  it('sem sessão volta ao login com next=/conta', async () => {
    api.getMe.mockResolvedValue(res(401))
    renderIntl(<AccountView />)
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith('/conta/entrar?next=%2Fconta')
    )
  })

  it('perfil incompleto leva ao passo de perfil do cadastro', async () => {
    api.getMe.mockResolvedValue(res(200, { ...me, status: 'PENDING_PROFILE' }))
    renderIntl(<AccountView />)
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith(
        '/conta/criar?etapa=perfil&next=%2Fconta'
      )
    )
  })

  it('mostra os dados com CPF só mascarado e a data do aceite', async () => {
    renderIntl(<AccountView />)
    await screen.findByText('Ana Souza')
    expect(screen.getByText('***.***.***-25')).toBeTruthy()
    expect(screen.getByText('ana@exemplo.com')).toBeTruthy()
    expect(screen.getByText(/aceitou os termos.* em 01\/12\/2026/)).toBeTruthy()
  })

  it('edita nome, telefone e CEP com PATCH /me (sem CPF)', async () => {
    renderIntl(<AccountView />)
    await screen.findByText('Ana Souza')
    fireEvent.click(screen.getByRole('button', { name: 'Editar dados' }))
    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Ana Maria' }
    })
    api.updateMe.mockResolvedValue(res(200, { ...me, name: 'Ana Maria' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await screen.findByText('Ana Maria')
    expect(api.updateMe).toHaveBeenCalledWith({
      name: 'Ana Maria',
      phone: '(11) 98765-4321',
      cep: '01310100'
    })
    expect(screen.getByText('Dados atualizados.')).toBeTruthy()
  })

  it('revoga o consentimento de novidades', async () => {
    renderIntl(<AccountView />)
    await screen.findByText(/Você recebe novidades/)
    api.updateMe.mockResolvedValue(res(200, { ...me, marketingConsent: false }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Parar de receber novidades' })
    )

    await screen.findByText(/Você não recebe novidades/)
    expect(api.updateMe).toHaveBeenCalledWith({ marketingConsent: false })
  })

  it('exportar baixa preciosas-meus-dados.json com o JSON de /me/export', async () => {
    const payload = { profile: { email: 'ana@exemplo.com' }, orders: [] }
    api.exportMe.mockResolvedValue(res(200, payload))
    let blobPromise: Promise<string> | null = null
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobPromise = blob.text()
      return 'blob:teste'
    })
    URL.revokeObjectURL = vi.fn()
    const clicked: Array<{ download: string; href: string }> = []
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ download: this.download, href: this.href })
      })

    renderIntl(<AccountView />)
    await screen.findByText('Ana Souza')
    fireEvent.click(screen.getByRole('button', { name: 'Exportar meus dados' }))

    await screen.findByText('Arquivo baixado.')
    expect(clicked).toEqual([
      { download: 'preciosas-meus-dados.json', href: 'blob:teste' }
    ])
    expect(JSON.parse((await blobPromise) as unknown as string)).toEqual(
      payload
    )
    click.mockRestore()
  })

  it('excluir exige digitar EXCLUIR e depois volta à home deslogada', async () => {
    renderIntl(<AccountView />)
    await screen.findByText('Ana Souza')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))

    const confirm = screen.getByRole('button', {
      name: 'Excluir definitivamente'
    }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)

    const input = screen.getByLabelText('Para confirmar, digite EXCLUIR')
    fireEvent.change(input, { target: { value: 'excluir' } })
    expect(confirm.disabled).toBe(true)
    fireEvent.click(confirm)
    expect(api.deleteMe).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'EXCLUIR' } })
    expect(confirm.disabled).toBe(false)
    api.deleteMe.mockResolvedValue(res(204))
    fireEvent.click(confirm)

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/'))
    expect(api.deleteMe).toHaveBeenCalledTimes(1)
    expect(session.setStatus).toHaveBeenCalledWith('anonymous')
  })

  it('falha ao excluir mantém a conta e avisa', async () => {
    renderIntl(<AccountView />)
    await screen.findByText('Ana Souza')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))
    fireEvent.change(screen.getByLabelText(/digite EXCLUIR/), {
      target: { value: 'EXCLUIR' }
    })
    api.deleteMe.mockResolvedValue(res(502))
    fireEvent.click(
      screen.getByRole('button', { name: 'Excluir definitivamente' })
    )

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /Não foi possível excluir/
    )
    expect(nav.replace).not.toHaveBeenCalled()
  })

  it('sair chama logout e volta à home', async () => {
    api.logout.mockResolvedValue(res(204))
    renderIntl(<AccountView />)
    await screen.findByText('Ana Souza')
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }))

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/'))
    expect(api.logout).toHaveBeenCalled()
    expect(session.setStatus).toHaveBeenCalledWith('anonymous')
  })
})
