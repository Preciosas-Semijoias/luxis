import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { BrandMark } from './brand-mark'

it('mostra o logo da marca ou, sem ele, o ícone', () => {
  const { container, rerender } = render(
    <BrandMark logo="/logo.png">icone</BrandMark>
  )
  expect(container.querySelector('img')).toHaveAttribute('src', '/logo.png')
  expect(screen.queryByText('icone')).toBeNull()
  rerender(<BrandMark logo={null}>icone</BrandMark>)
  expect(screen.getByText('icone')).toBeInTheDocument()
})
