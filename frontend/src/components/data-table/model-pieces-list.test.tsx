import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'
import { ModelPiecesList, type ModelPiece } from './model-pieces-list'

const piece = (
  id: string,
  model: string,
  price: number,
  extra: Partial<ModelPiece> = {}
): ModelPiece => ({
  id,
  modelId: model,
  modelName: model,
  serial: `S-${id}`,
  price,
  ...extra
})
const setup = (pieces: ModelPiece[]) =>
  render(
    <NextIntlClientProvider locale="pt" messages={pt as never}>
      <ModelPiecesList pieces={pieces} />
    </NextIntlClientProvider>
  )
const text = (el: Element | null) => el?.textContent?.replace(/\s/g, ' ') ?? ''

describe('ModelPiecesList', () => {
  it('mesmo modelo vira uma linha com quantidade e soma', () => {
    setup([piece('1', 'Lua', 99.9), piece('2', 'Lua', 99.9)])
    expect(screen.getAllByText('Lua')).toHaveLength(1)
    expect(screen.getByText('×2')).toBeInTheDocument()
    expect(text(document.body)).toContain('R$ 199,80')
    expect(text(document.body)).toContain('R$ 99,90 cada')
    expect(screen.queryByText('×1')).toBeNull()
  })

  it('preços diferentes aparecem no fim da linha de cada peça', () => {
    setup([piece('1', 'Lua', 99.9), piece('2', 'Lua', 119.9)])
    expect(screen.getAllByText('Lua')).toHaveLength(1)
    expect(text(screen.getByText('S-1').closest('li'))).toMatch(/R\$ 99,90$/)
    expect(text(screen.getByText('S-2').closest('li'))).toMatch(/R\$ 119,90$/)
    expect(text(document.body)).toContain('R$ 219,80')
    expect(text(document.body)).not.toContain('cada')
  })

  it('peça única continua numa linha', () => {
    setup([piece('1', 'Lua', 99.9)])
    expect(screen.getByText('×1')).toBeInTheDocument()
    expect(screen.getByText('S-1')).toBeInTheDocument()
  })

  it('status e clique continuam em cada peça', () => {
    const onClick = vi.fn()
    setup([
      piece('1', 'Lua', 40, { detail: 'Em estoque', onClick }),
      piece('2', 'Lua', 40, { detail: 'Vendida' })
    ])
    expect(screen.getByText('Vendida')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /S-1/ }))
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /S-2/ })).toBeNull()
  })
})
