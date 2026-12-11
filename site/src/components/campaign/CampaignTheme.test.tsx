// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CampaignTheme, themeToCss } from './CampaignTheme'

afterEach(cleanup)

describe('themeToCss', () => {
  it('emite só variáveis --color-* com #rrggbb', () => {
    expect(
      themeToCss({ '--color-primary': '#aa1122', '--color-text': '#000000' })
    ).toBe(':root{--color-primary:#aa1122;--color-text:#000000}')
  })

  it('descarta valor ou chave malicioso', () => {
    const css = themeToCss({
      '--color-primary': '#aa1122',
      '--color-x': '</style><script>alert(1)</script>',
      '--color-y': 'url(https://evil/x.png)',
      '--color-z': '#abc',
      '--color-w': '#AA1122',
      'background-image': '#112233',
      '--color-A': '#112233',
      '--color-ok;}body{display:none': '#112233'
    })
    expect(css).toBe(':root{--color-primary:#aa1122}')
  })

  it('sem nada válido devolve null', () => {
    expect(themeToCss(undefined)).toBeNull()
    expect(themeToCss({})).toBeNull()
    expect(themeToCss({ '--color-a': 'red' })).toBeNull()
  })
})

describe('CampaignTheme', () => {
  it('renderiza um <style> com o tema', () => {
    const { container } = render(
      <CampaignTheme theme={{ '--color-primary': '#aa1122' }} />
    )
    expect(container.querySelector('style')?.textContent).toBe(
      ':root{--color-primary:#aa1122}'
    )
  })

  it('valor malicioso não vira <style> nem elemento extra', () => {
    const { container } = render(
      <CampaignTheme
        theme={{ '--color-x': '</style><img src=x onerror=alert(1)>' }}
      />
    )
    expect(container.querySelector('style')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })

  it('sem tema não renderiza <style>', () => {
    const { container } = render(<CampaignTheme theme={undefined} />)
    expect(container.innerHTML).toBe('')
  })
})
