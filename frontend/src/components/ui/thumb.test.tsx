import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Thumb } from './thumb'

describe('Thumb', () => {
  it('carrega sob demanda, decodifica fora da thread e reserva o espaço', () => {
    const { container } = render(<Thumb src="https://x/a.jpg" alt="Anel" />)
    const img = container.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('https://x/a.jpg')
    expect(img.alt).toBe('Anel')
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.getAttribute('decoding')).toBe('async')
    expect(img.getAttribute('width')).toBe('96')
    expect(img.getAttribute('height')).toBe('96')
    expect(img.className).toContain('object-cover')
  })

  it('aceita largura/altura intrínsecas (3:4) e classes extras', () => {
    const { container } = render(
      <Thumb src="x" alt="" width={96} height={128} className="size-11" />
    )
    const img = container.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('height')).toBe('128')
    expect(img.className).toContain('size-11')
  })

  const UUID = '123e4567-e89b-42d3-a456-426614174000'
  const ORIGINAL = `https://cdn.example.test/product-models/${UUID}.jpg`

  it('usa a miniatura derivada da URL do original', () => {
    const { container } = render(<Thumb src={ORIGINAL} alt="" />)
    const img = container.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('src')).toBe(
      `https://cdn.example.test/product-models/${UUID}-thumb.webp`
    )
  })

  it('se a miniatura falhar, cai no original uma vez só (sem loop)', () => {
    const { container } = render(<Thumb src={ORIGINAL} alt="" />)
    const img = container.querySelector('img') as HTMLImageElement
    fireEvent.error(img)
    expect(img.getAttribute('src')).toBe(ORIGINAL)
    fireEvent.error(img)
    expect(img.getAttribute('src')).toBe(ORIGINAL)
  })

  it('chama o onError do chamador também', () => {
    const onError = vi.fn()
    const { container } = render(
      <Thumb src={ORIGINAL} alt="" onError={onError} />
    )
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('trocar o src volta a tentar a miniatura', () => {
    const other = `https://cdn.example.test/product-models/${UUID.replace('1', '2')}.png`
    const { container, rerender } = render(<Thumb src={ORIGINAL} alt="" />)
    const img = container.querySelector('img') as HTMLImageElement
    fireEvent.error(img)
    rerender(<Thumb src={other} alt="" />)
    expect(img.getAttribute('src')).toContain('-thumb.webp')
  })
})
