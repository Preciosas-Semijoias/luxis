// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { SignUpFlow } from './SignUpFlow'

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  query: '' as string
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.query)
}))

const api = vi.hoisted(() => ({
  signUp: vi.fn(),
  confirmAccount: vi.fn(),
  resendCode: vi.fn(),
  updateMe: vi.fn(),
  getMe: vi.fn(),
  setSessionHint: vi.fn()
}))
vi.mock('@/lib/account-api', () => api)

const ok = (data: unknown = null) => ({
  ok: true,
  status: 200,
  data,
  error: null,
  network: false
})
const fail = (status: number) => ({
  ok: false,
  status,
  data: null,
  error: null,
  network: false
})

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

async function goToCodeStep() {
  api.signUp.mockResolvedValue({ ...ok(), status: 202 })
  type('E-mail', 'ana@exemplo.com')
  type('Senha', 'Abcdefghi1')
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  await screen.findByLabelText('Código de 6 dígitos')
}

async function goToProfileStep() {
  await goToCodeStep()
  api.confirmAccount.mockResolvedValue(ok({ authenticated: true }))
  type('Código de 6 dígitos', '123456')
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
  await screen.findByLabelText('Nome completo')
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
  nav.replace.mockReset()
  nav.query = ''
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('SignUpFlow: passo 1 (e-mail e senha)', () => {
  it('mostra a política de senha e o botão de mostrar/ocultar', () => {
    renderIntl(<SignUpFlow />)

    expect(screen.getByText('de 10 a 128 caracteres')).toBeTruthy()
    expect(screen.getByText(/uma letra minúscula/)).toBeTruthy()
    expect(screen.getByText(/uma letra maiúscula/)).toBeTruthy()
    expect(screen.getByText(/um número/)).toBeTruthy()

    const password = screen.getByLabelText('Senha') as HTMLInputElement
    expect(password.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar' }))
    expect(password.type).toBe('text')
    expect(
      screen
        .getByRole('button', { name: 'Ocultar' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('senha fora da política não chama o backend', () => {
    renderIntl(<SignUpFlow />)
    type('E-mail', 'ana@exemplo.com')
    type('Senha', 'curta')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(screen.getByRole('alert').textContent).toMatch(/10 a 128 caracteres/)
    expect(api.signUp).not.toHaveBeenCalled()
  })

  it('mensagem pós-envio é sempre a mesma, exista ou não a conta', async () => {
    renderIntl(<SignUpFlow />)
    await goToCodeStep()
    expect(screen.getByRole('status').textContent).toBe(
      'Enviamos um código para o e-mail informado, se ele puder ser cadastrado.'
    )
  })

  it('erro de rede e limite viram mensagens próprias', async () => {
    renderIntl(<SignUpFlow />)
    type('E-mail', 'ana@exemplo.com')
    type('Senha', 'Abcdefghi1')
    api.signUp.mockResolvedValueOnce({ ...fail(0), network: true })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /Sem conexão/
    )

    api.signUp.mockResolvedValueOnce(fail(429))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/Muitas tentativas/)
    )
  })
})

describe('SignUpFlow: passo 2 (código)', () => {
  it('confirma com a senha para abrir a sessão e segue para o perfil', async () => {
    renderIntl(<SignUpFlow />)
    await goToProfileStep()

    expect(api.confirmAccount).toHaveBeenCalledWith({
      email: 'ana@exemplo.com',
      code: '123456',
      password: 'Abcdefghi1'
    })
    expect(api.setSessionHint).toHaveBeenCalledWith(true)
    // Nada de senha em armazenamento do navegador.
    expect(JSON.stringify({ ...window.sessionStorage })).not.toMatch(
      /Abcdefghi1/
    )
    expect(JSON.stringify({ ...window.localStorage })).not.toMatch(/Abcdefghi1/)
  })

  it('código inválido mostra erro genérico', async () => {
    renderIntl(<SignUpFlow />)
    await goToCodeStep()
    api.confirmAccount.mockResolvedValue(fail(400))
    type('Código de 6 dígitos', '000000')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Código inválido ou expirado. Confira o código ou peça um novo.'
    )
  })

  it('código com menos de 6 dígitos não vai ao backend', async () => {
    renderIntl(<SignUpFlow />)
    await goToCodeStep()
    type('Código de 6 dígitos', '12ab34')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(screen.getByRole('alert').textContent).toMatch(/6 números/)
    expect(api.confirmAccount).not.toHaveBeenCalled()
  })

  it('reenvio tem espera e libera depois de 60 s', async () => {
    vi.useFakeTimers()
    renderIntl(<SignUpFlow />)
    api.signUp.mockResolvedValue({ ...ok(), status: 202 })
    type('E-mail', 'ana@exemplo.com')
    type('Senha', 'Abcdefghi1')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    })

    const resend = screen.getByRole('button', { name: /Reenviar/ })
    expect((resend as HTMLButtonElement).disabled).toBe(true)
    expect(resend.textContent).toBe('Reenviar em 60 s')

    // Um tick por segundo (cada tick re-agenda o seguinte após renderizar).
    for (let i = 0; i < 60; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
    }
    const ready = screen.getByRole('button', { name: 'Reenviar código' })
    expect((ready as HTMLButtonElement).disabled).toBe(false)

    api.resendCode.mockResolvedValue({ ...ok(), status: 202 })
    await act(async () => {
      fireEvent.click(ready)
    })
    expect(api.resendCode).toHaveBeenCalledWith('ana@exemplo.com')
    expect(screen.getByRole('status').textContent).toMatch(/novo código/)
    expect(
      (screen.getByRole('button', { name: /Reenviar/ }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
  })
})

describe('SignUpFlow: passo 3 (perfil)', () => {
  const fillValid = () => {
    type('Nome completo', 'Ana Souza')
    type('Telefone com DDD', '11987654321')
    type('CEP', '01310100')
    type('CPF', '52998224725')
  }

  it('aplica máscaras de telefone, CEP e CPF', async () => {
    renderIntl(<SignUpFlow />)
    await goToProfileStep()
    fillValid()

    expect(
      (screen.getByLabelText('Telefone com DDD') as HTMLInputElement).value
    ).toBe('(11) 98765-4321')
    expect((screen.getByLabelText('CEP') as HTMLInputElement).value).toBe(
      '01310-100'
    )
    expect((screen.getByLabelText('CPF') as HTMLInputElement).value).toBe(
      '529.982.247-25'
    )
  })

  it('os aceites vêm desmarcados e o dos termos é obrigatório', async () => {
    renderIntl(<SignUpFlow />)
    await goToProfileStep()
    const [terms, marketing] = screen.getAllByRole(
      'checkbox'
    ) as HTMLInputElement[]
    expect(terms.checked).toBe(false)
    expect(marketing.checked).toBe(false)
    expect(
      screen.getByRole('link', { name: 'Termos de uso' }).getAttribute('href')
    ).toBe('/termos')
    expect(
      screen
        .getByRole('link', { name: 'Política de privacidade' })
        .getAttribute('href')
    ).toBe('/politica-de-privacidade')

    fillValid()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir cadastro' }))

    expect(
      screen.getByText('Para criar a conta, aceite os termos e a política.')
    ).toBeTruthy()
    expect(api.updateMe).not.toHaveBeenCalled()
  })

  it('valida os dígitos do CPF no cliente', async () => {
    renderIntl(<SignUpFlow />)
    await goToProfileStep()
    fillValid()
    type('CPF', '52998224724')
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Concluir cadastro' }))

    expect(screen.getByText(/Confira o CPF/)).toBeTruthy()
    expect(api.updateMe).not.toHaveBeenCalled()
  })

  it('envia o PATCH /me com os consentimentos e vai para o destino', async () => {
    nav.query = ''
    renderIntl(<SignUpFlow />)
    await goToProfileStep()
    fillValid()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    api.updateMe.mockResolvedValue(ok({}))
    fireEvent.click(screen.getByRole('button', { name: 'Concluir cadastro' }))

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/conta'))
    expect(api.updateMe).toHaveBeenCalledWith({
      name: 'Ana Souza',
      phone: '(11) 98765-4321',
      cep: '01310100',
      cpf: '52998224725',
      acceptTerms: true,
      consentVersion: '2026-12-rascunho',
      marketingConsent: false
    })
  })

  it('409 (CPF em conflito) mostra só a mensagem genérica', async () => {
    renderIntl(<SignUpFlow />)
    await goToProfileStep()
    fillValid()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    api.updateMe.mockResolvedValue(fail(409))
    fireEvent.click(screen.getByRole('button', { name: 'Concluir cadastro' }))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível concluir o cadastro. Verifique os dados ou fale com o suporte.'
    )
    expect(nav.replace).not.toHaveBeenCalled()
  })

  it('?etapa=perfil sem sessão manda para o login e volta ao perfil', async () => {
    nav.query = 'etapa=perfil&next=%2Fcatalogo%2Fcolar'
    // Sem provider: o estado é "unknown"; simulamos "anonymous" via mock do hook.
    vi.resetModules()
    vi.doMock('./SessionProvider', () => ({
      useSession: () => ({ status: 'anonymous', setStatus: vi.fn() })
    }))
    const { SignUpFlow: Flow } = await import('./SignUpFlow')
    renderIntl(<Flow />)

    await waitFor(() => expect(nav.replace).toHaveBeenCalled())
    const target = nav.replace.mock.calls[0][0] as string
    expect(target.startsWith('/conta/entrar?next=')).toBe(true)
    expect(decodeURIComponent(target)).toContain('etapa=perfil')
    vi.doUnmock('./SessionProvider')
  })
})
