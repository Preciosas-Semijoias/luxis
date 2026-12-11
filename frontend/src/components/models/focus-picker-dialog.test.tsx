import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { FocusPickerDialog } from './focus-picker-dialog'
import { photoObjectPosition } from '@/lib/photo'

async function withIntl(ui: React.ReactElement) {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      {ui}
    </NextIntlClientProvider>
  )
}

beforeEach(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never
})

describe('photoObjectPosition', () => {
  it('monta "x% y%"', () => {
    expect(photoObjectPosition({ focusX: 20, focusY: 80 })).toBe('20% 80%')
  })
})

describe('FocusPickerDialog', () => {
  it('devolve foco em inteiros 0-100 pela posição do clique e mostra a prévia', async () => {
    const onSave = vi.fn()
    await withIntl(
      <FocusPickerDialog
        open
        image={{ url: 'https://x/1.jpg', focusX: 50, focusY: 50 }}
        onSave={onSave}
        onClose={vi.fn()}
      />
    )
    const area = screen.getByTestId('focus-area')
    area.getBoundingClientRect = () =>
      ({ left: 100, top: 200, width: 300, height: 400 }) as DOMRect
    fireEvent.click(area, { clientX: 175, clientY: 600 })
    const preview = screen.getByTestId('focus-preview') as HTMLElement
    expect(preview.style.objectPosition).toBe('25% 100%')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar foco' }))
    expect(onSave).toHaveBeenCalledWith({ focusX: 25, focusY: 100 })
  })

  it('limita o clique a 0-100 e arredonda', async () => {
    const onSave = vi.fn()
    await withIntl(
      <FocusPickerDialog
        open
        image={{ url: 'https://x/1.jpg', focusX: 50, focusY: 50 }}
        onSave={onSave}
        onClose={vi.fn()}
      />
    )
    const area = screen.getByTestId('focus-area')
    area.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 300 }) as DOMRect
    fireEvent.click(area, { clientX: -50, clientY: 100 })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar foco' }))
    expect(onSave).toHaveBeenCalledWith({ focusX: 0, focusY: 33 })
  })
})
