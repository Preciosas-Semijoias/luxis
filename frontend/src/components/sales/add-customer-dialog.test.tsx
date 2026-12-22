import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AddCustomerDialog } from './add-customer-dialog'

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key
}))

function Harness({
  onCreate,
  setShow
}: {
  onCreate: () => Promise<unknown>
  setShow: (show: boolean) => void
}) {
  const form = useForm({
    defaultValues: { name: 'Maria', phone: '11987654321' }
  })
  return (
    <AddCustomerDialog
      showNewCustomerDialog
      setShowNewCustomerDialog={setShow}
      newCustomerForm={form}
      onCreate={onCreate}
    />
  )
}

describe('AddCustomerDialog', () => {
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

  it('abre em painel lateral e fecha só depois de gravar', async () => {
    let finish = (_: unknown) => {}
    const onCreate = vi.fn(() => new Promise((resolve) => (finish = resolve)))
    const setShow = vi.fn()
    render(<Harness onCreate={onCreate} setShow={setShow} />)
    expect(
      document.querySelector('[data-slot=sheet-content]')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'create' }))
    await waitFor(() => expect(onCreate).toHaveBeenCalled())
    expect(setShow).not.toHaveBeenCalled()
    finish({})
    await waitFor(() => expect(setShow).toHaveBeenCalledWith(false))
  })

  it('erro mantém aberto e preenchido', async () => {
    const onCreate = vi.fn().mockRejectedValue(new Error('sem rede'))
    const setShow = vi.fn()
    render(<Harness onCreate={onCreate} setShow={setShow} />)
    fireEvent.change(screen.getByLabelText(/name/), {
      target: { value: 'Maria Clara' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'create' }))
    await waitFor(() => expect(onCreate).toHaveBeenCalled())
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'create' })).toBeEnabled()
    )
    expect(setShow).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/name/)).toHaveValue('Maria Clara')
  })
})
