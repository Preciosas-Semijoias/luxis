// @vitest-environment jsdom
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderIntl } from '../test-utils'
import { Footer } from './Footer'

describe('Footer', () => {
  it('nao renderiza WhatsApp sem a prop', () => {
    renderIntl(<Footer year={2026} />)
    expect(screen.queryByText('WhatsApp')).toBeNull()
    expect(screen.getByRole('link', { name: 'Instagram' })).toBeTruthy()
  })

  it('renderiza WhatsApp com o link recebido por prop', () => {
    renderIntl(<Footer year={2026} whatsappUrl="https://wa.me/5500000000000" />)
    const link = screen.getByRole('link', { name: 'WhatsApp' })
    expect(link.getAttribute('href')).toBe('https://wa.me/5500000000000')
  })

  it('mostra links legais e o ano', () => {
    renderIntl(<Footer year={2031} />)
    expect(
      screen
        .getByRole('link', { name: 'Política de privacidade' })
        .getAttribute('href')
    ).toBe('/politica-de-privacidade')
    expect(
      screen.getByRole('link', { name: 'Termos de uso' }).getAttribute('href')
    ).toBe('/termos')
    expect(screen.getByText(/© 2031/)).toBeTruthy()
  })
})

describe('Footer no link da revendedora', () => {
  it('o bloco de contato (WhatsApp e Instagram) é só do site geral', () => {
    renderIntl(<Footer year={2026} whatsappUrl="https://wa.me/5500000000000" />)
    for (const name of ['WhatsApp', 'Instagram']) {
      expect(
        screen.getByRole('link', { name }).closest('[data-general-only]')
      ).not.toBeNull()
    }
    expect(
      screen
        .getByRole('link', { name: 'Termos de uso' })
        .closest('[data-general-only]')
    ).toBeNull()
  })
})
