// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { FavoritesLimitNotice } from './FavoritesLimitNotice'

const state = vi.hoisted(() => ({ limitReached: true, dismissLimit: vi.fn() }))
vi.mock('./FavoritesProvider', () => ({ useFavorites: () => state }))
afterEach(cleanup)

describe('FavoritesLimitNotice', () => {
  it('mostra o aviso acessível e dispensa', () => {
    renderIntl(<FavoritesLimitNotice />)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain(
      'Você chegou ao limite de 100 favoritos. Remova algum para salvar outro.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }))
    expect(state.dismissLimit).toHaveBeenCalled()
  })

  it('não renderiza nada sem limite', () => {
    state.limitReached = false
    const { container } = renderIntl(<FavoritesLimitNotice />)
    expect(container.textContent).toBe('')
    state.limitReached = true
  })
})
