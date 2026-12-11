// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderIntl } from '../test-utils'
import { Gallery } from './Gallery'

const images = [
  { src: '/brand/placeholders/placeholder-01.webp', alt: 'Colar dourado' },
  { src: '/brand/placeholders/placeholder-02.webp', alt: 'Brinco de pérola' },
  { src: '/brand/placeholders/placeholder-03.webp', alt: 'Anel turquesa' }
]

const viewport = () => screen.getByRole('group', { name: /Foto \d de 3/ })

describe('Gallery', () => {
  it('todas as imagens tem alt', () => {
    renderIntl(<Gallery images={images} />)
    for (const img of document.querySelectorAll('img')) {
      expect(img.getAttribute('alt')).toBeTruthy()
    }
  })

  it('setas do teclado trocam a imagem (com volta)', () => {
    renderIntl(<Gallery images={images} />)
    expect(viewport().getAttribute('aria-label')).toBe('Foto 1 de 3')

    fireEvent.keyDown(viewport(), { key: 'ArrowRight' })
    expect(viewport().getAttribute('aria-label')).toBe('Foto 2 de 3')

    fireEvent.keyDown(viewport(), { key: 'ArrowLeft' })
    fireEvent.keyDown(viewport(), { key: 'ArrowLeft' })
    expect(viewport().getAttribute('aria-label')).toBe('Foto 3 de 3')
  })

  it('miniatura e botao proximo trocam a imagem', () => {
    renderIntl(<Gallery images={images} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver foto 3 de 3' }))
    expect(viewport().getAttribute('aria-label')).toBe('Foto 3 de 3')
    fireEvent.click(screen.getByRole('button', { name: 'Próxima foto' }))
    expect(viewport().getAttribute('aria-label')).toBe('Foto 1 de 3')
  })

  it('arrastar na horizontal troca a imagem (toque)', () => {
    renderIntl(<Gallery images={images} />)
    fireEvent.pointerDown(viewport(), { clientX: 200 })
    fireEvent.pointerUp(viewport(), { clientX: 100 })
    expect(viewport().getAttribute('aria-label')).toBe('Foto 2 de 3')
  })

  it('foto principal e miniaturas em 3:4 mantendo o foco por imagem', () => {
    renderIntl(
      <Gallery
        images={[
          { src: '/a.webp', alt: 'A', focusX: 20, focusY: 80 },
          { src: '/b.webp', alt: 'B', focusX: 10, focusY: 30 }
        ]}
      />
    )
    expect(
      screen.getByRole('group', { name: /Foto \d de 2/ }).className
    ).not.toContain('aspect-square')
    expect(
      screen.getByRole('group', { name: /Foto \d de 2/ }).className
    ).toContain('aspect-[3/4]')
    const imgs = [...document.querySelectorAll('img')]
    expect(imgs[0].style.objectPosition).toBe('20% 80%')
    const thumb = screen.getByRole('button', { name: 'Ver foto 2 de 2' })
    expect(thumb.className).toContain('aspect-[3/4]')
    expect(thumb.querySelector('img')?.style.objectPosition).toBe('10% 30%')
  })
})
