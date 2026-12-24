import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SecurityForm } from '@/components/settings/security-form'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'

const changePassword = vi.fn()

vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: () => ({ changePassword, user: { id: 'u1' } })
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const open = () => {
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <SecurityForm />
    </NextIntlClientProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Alterar Senha' }))
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))

beforeEach(() => {
  changePassword.mockReset()
  changePassword.mockResolvedValue(undefined)
})

describe('SecurityForm', () => {
  it('não envia sem a senha atual', async () => {
    open()
    type('Nova senha', 'NovaSenha123!')
    type('Confirmar nova senha', 'NovaSenha123!')
    submit()

    expect(await screen.findByText('Informe a senha atual.')).toBeTruthy()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('envia a senha atual junto com a nova', async () => {
    open()
    type('Senha atual', 'Atual123456!')
    type('Nova senha', 'NovaSenha123!')
    type('Confirmar nova senha', 'NovaSenha123!')
    submit()

    await waitFor(() =>
      expect(changePassword).toHaveBeenCalledWith({
        currentPassword: 'Atual123456!',
        newPassword: 'NovaSenha123!'
      })
    )
  })

  it('pt e en têm as mesmas chaves', () => {
    expect(Object.keys(en.Security).sort()).toEqual(
      Object.keys(pt.Security).sort()
    )
  })
})
