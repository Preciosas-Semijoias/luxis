// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProductPhoto } from './ProductPhoto'

const base = { url: '/a.webp', alt: 'Colar', focusX: 50, focusY: 50 }

describe('ProductPhoto', () => {
  it('contêiner 3:4 com object-cover e foco 50/50', () => {
    const { container } = render(
      <ProductPhoto image={base} fallbackAlt="Peça" sizes="100vw" />
    )
    expect((container.firstChild as HTMLElement).className).toContain(
      'aspect-[3/4]'
    )
    const img = screen.getByRole('img')
    expect(img.className).toContain('object-cover')
    expect(img.style.objectPosition).toBe('50% 50%')
  })

  it('aplica o foco 20/80', () => {
    render(
      <ProductPhoto
        image={{ ...base, focusX: 20, focusY: 80 }}
        fallbackAlt="Peça"
        sizes="100vw"
      />
    )
    expect(screen.getByRole('img').style.objectPosition).toBe('20% 80%')
  })

  it('usa fallbackAlt quando alt é nulo', () => {
    render(
      <ProductPhoto
        image={{ ...base, alt: null }}
        fallbackAlt="Peça"
        sizes="100vw"
      />
    )
    expect(screen.getByRole('img').getAttribute('alt')).toBe('Peça')
  })

  it('imagem quebrada (onError) cai no placeholder 3:4', () => {
    const { container } = render(
      <ProductPhoto image={base} fallbackAlt="Peça" sizes="100vw" />
    )
    fireEvent.error(screen.getByRole('img'))
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('Sem foto')).toBeTruthy()
    expect((container.firstChild as HTMLElement).className).toContain(
      'aspect-[3/4]'
    )
  })

  it('sem imagem mostra placeholder 3:4', () => {
    const { container } = render(
      <ProductPhoto image={undefined} fallbackAlt="Peça" sizes="100vw" />
    )
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('Sem foto')).toBeTruthy()
    expect((container.firstChild as HTMLElement).className).toContain(
      'aspect-[3/4]'
    )
  })
})
