// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Button } from './Button'
import { CategoryChip } from './CategoryChip'
import { Skeleton } from './Skeleton'

describe('Button', () => {
  it('com href renderiza link', () => {
    render(<Button href="/catalogo">Ver catálogo</Button>)
    const link = screen.getByRole('link', { name: 'Ver catálogo' })
    expect(link.getAttribute('href')).toBe('/catalogo')
  })

  it('link externo abre com rel seguro', () => {
    render(<Button href="https://example.com">Fora</Button>)
    const link = screen.getByRole('link', { name: 'Fora' })
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('sem href renderiza botao type=button', () => {
    render(<Button>Enviar</Button>)
    expect(
      screen.getByRole('button', { name: 'Enviar' }).getAttribute('type')
    ).toBe('button')
  })

  it('asChild aplica as classes no elemento filho', () => {
    render(
      <Button asChild variant="ghost">
        <a href="/x">Filho</a>
      </Button>
    )
    const link = screen.getByRole('link', { name: 'Filho' })
    expect(link.className).toContain('text-primary')
  })
})

describe('CategoryChip', () => {
  it('botao ativo tem aria-pressed=true; inativo, false', () => {
    render(
      <>
        <CategoryChip active>Colares</CategoryChip>
        <CategoryChip>Anéis</CategoryChip>
      </>
    )
    expect(
      screen
        .getByRole('button', { name: 'Colares' })
        .getAttribute('aria-pressed')
    ).toBe('true')
    expect(
      screen.getByRole('button', { name: 'Anéis' }).getAttribute('aria-pressed')
    ).toBe('false')
  })

  it('como link ativo marca aria-current', () => {
    render(
      <CategoryChip href="/catalogo?categoria=brincos" active>
        Brincos
      </CategoryChip>
    )
    expect(
      screen.getByRole('link', { name: 'Brincos' }).getAttribute('aria-current')
    ).toBe('page')
  })
})

describe('Skeleton', () => {
  it('e decorativo (aria-hidden) e so anima sem reduced-motion', () => {
    const { container } = render(<Skeleton className="h-4" />)
    const el = container.firstElementChild as HTMLElement
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(el.className).toContain('motion-safe:animate-pulse')
  })
})
