// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { AccountNavLink } from './AccountNavLink'

const session = vi.hoisted(() => ({
  status: 'unknown' as 'unknown' | 'anonymous' | 'authenticated'
}))
vi.mock('../account/SessionProvider', () => ({
  useSession: () => ({ status: session.status, setStatus: vi.fn() })
}))

afterEach(cleanup)

describe('AccountNavLink', () => {
  it('estado inicial é neutro: sem link, escondido dos leitores de tela', () => {
    session.status = 'unknown'
    renderIntl(<AccountNavLink />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByTestId('conta-neutro').getAttribute('aria-hidden')).toBe(
      'true'
    )
  })

  it('anônima vê "Entrar"', () => {
    session.status = 'anonymous'
    renderIntl(<AccountNavLink />)
    const link = screen.getByRole('link', { name: 'Entrar' })
    expect(link.getAttribute('href')).toBe('/conta/entrar')
  })

  it('logada vê "Minha conta"', () => {
    session.status = 'authenticated'
    renderIntl(<AccountNavLink />)
    const link = screen.getByRole('link', { name: 'Minha conta' })
    expect(link.getAttribute('href')).toBe('/conta')
  })
})
