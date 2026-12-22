import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupplierCreateDialog } from './supplier-create-dialog'

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key
}))

function setup(onCreate: (dto: unknown) => Promise<unknown>) {
  const onClose = vi.fn()
  render(
    <SupplierCreateDialog
      isOpen
      onClose={onClose}
      onCreate={onCreate}
      initialName="Ouro Sul"
    />
  )
  fireEvent.change(screen.getByLabelText(/Telefone/), {
    target: { value: '11987654321' }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Criar fornecedor' }))
  return { onClose }
}

describe('SupplierCreateDialog', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
  })

  it('fecha só depois de gravar', async () => {
    let finish = (_: unknown) => {}
    const onCreate = vi.fn(() => new Promise((resolve) => (finish = resolve)))
    const { onClose } = setup(onCreate)
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith({
        name: 'Ouro Sul',
        phone: '11987654321'
      })
    )
    expect(onClose).not.toHaveBeenCalled()
    finish({})
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('erro mantém aberto e preenchido', async () => {
    const onCreate = vi.fn().mockRejectedValue(new Error('sem rede'))
    const { onClose } = setup(onCreate)
    await waitFor(() => expect(onCreate).toHaveBeenCalled())
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Criar fornecedor' })
      ).toBeEnabled()
    )
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/Nome/)).toHaveValue('Ouro Sul')
  })
})
