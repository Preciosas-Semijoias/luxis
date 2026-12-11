// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { Drawer } from './Drawer'

afterEach(cleanup)

function Harness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Drawer
        open={open}
        title="Meu painel"
        onClose={() => {
          onClose?.()
          setOpen(false)
        }}
      >
        <p>Conteúdo</p>
      </Drawer>
    </>
  )
}

const dialog = () => screen.queryByRole('dialog')

describe('Drawer', () => {
  it('abre e fecha pelo botão, com título e nome acessível', async () => {
    renderIntl(<Harness />)
    expect(dialog()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(dialog()).toBeTruthy()
    expect(screen.getByRole('dialog', { name: 'Meu painel' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Meu painel' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(dialog()).toBeNull())
  })

  it('Esc fecha pelo estado do pai', async () => {
    const onClose = vi.fn()
    renderIntl(<Harness onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(dialog()).toBeNull())
  })

  it('devolve o foco ao botão que abriu', async () => {
    renderIntl(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Abrir' })
    trigger.focus()
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(dialog()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('o botão de fechar tem alvo de 44 px', () => {
    renderIntl(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByRole('button', { name: 'Fechar' }).className).toMatch(
      /size-11/
    )
  })
})
