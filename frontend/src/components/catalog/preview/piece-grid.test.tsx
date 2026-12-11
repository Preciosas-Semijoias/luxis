import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import type { PreviewItem } from '@/lib/catalog-preview'
import { loadMessages } from '@/lib/i18n/load-messages'
import { PieceCard, PieceGrid, type PreviewActions } from './piece-grid'

const item = (over: Partial<PreviewItem> = {}): PreviewItem =>
  ({
    id: 'm1',
    slug: 'anel',
    name: 'Anel Solitário Com Um Nome Bem Comprido Para Duas Linhas',
    price: '89.90',
    featured: false,
    images: [{ url: 'https://x/a.jpg', focusX: 20, focusY: 80 }],
    ...over
  }) as PreviewItem

async function withIntl(ui: React.ReactElement) {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      {ui}
    </NextIntlClientProvider>
  )
}

describe('PieceCard (previewer)', () => {
  it('foto 3:4 com o foco, fundo do site e sem esticar', async () => {
    const { container } = await withIntl(
      <PieceCard item={item()} onOpen={() => {}} />
    )
    const img = container.querySelector('img') as HTMLImageElement
    expect(img.style.objectPosition).toBe('20% 80%')
    expect(img.className).toContain('object-cover')
    const box = img.parentElement as HTMLElement
    expect(box.className).toContain('aspect-[3/4]')
    expect(box.className).toContain('bg-site-secondary/50')
  })

  it('sem foco na imagem usa o centro; sem imagem mostra o espaço 3:4 "Sem foto"', async () => {
    const a = await withIntl(
      <PieceCard
        item={item({ images: [{ url: 'https://x/b.jpg' }] })}
        onOpen={() => {}}
      />
    )
    expect(
      (a.container.querySelector('img') as HTMLImageElement).style
        .objectPosition
    ).toBe('50% 50%')
    a.unmount()
    const b = await withIntl(
      <PieceCard item={item({ images: [] })} onOpen={() => {}} />
    )
    const ph = screen.getByRole('img', { name: 'Sem foto' })
    expect(ph.parentElement?.className).toContain('aspect-[3/4]')
    expect(b.container.querySelector('img')).toBeNull()
  })

  it('coração inativo, carrinho visual e nenhum botão dentro de botão', async () => {
    const onOpen = vi.fn()
    const { container } = await withIntl(
      <PieceCard item={item()} onOpen={onOpen} />
    )
    const heart = screen.getByRole('img', { name: /favoritos/i })
    expect(heart.getAttribute('aria-disabled')).toBe('true')
    expect(heart.tagName).toBe('SPAN')
    expect(heart.className).toContain('top-2')
    expect(heart.className).toContain('right-2')
    fireEvent.click(heart)
    expect(onOpen).not.toHaveBeenCalled()
    const cart = container.querySelector('span.bottom-0.right-0')
    expect(cart).not.toBeNull()
    expect(container.querySelectorAll('button button')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button'))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('preço normal e de/por da promoção', async () => {
    const a = await withIntl(<PieceCard item={item()} onOpen={() => {}} />)
    expect(screen.getByText(/89,90/)).toBeTruthy()
    expect(a.container.querySelector('s')).toBeNull()
    a.unmount()
    const b = await withIntl(
      <PieceCard item={item({ promotionPrice: '59.90' })} onOpen={() => {}} />
    )
    expect(b.container.querySelector('.\\@container')).not.toBeNull()
    expect(b.container.querySelector('s')?.textContent).toMatch(/89,90/)
    expect(screen.getByText(/59,90/)).toBeTruthy()
  })

  it('o nome ocupa até 2 linhas e só a linha do preço reserva o carrinho', async () => {
    const { container } = await withIntl(
      <PieceCard item={item()} onOpen={() => {}} />
    )
    const name = screen.getByText(/Anel Solitário/)
    expect(name.className).toContain('line-clamp-2')
    expect(name.className).not.toContain('pr-11')
    expect(container.querySelector('.pr-11')).not.toBeNull()
  })
})

describe('paridade de classes com o cartão do site', () => {
  const root = join(__dirname, '../../../../..')
  const site = (f: string) =>
    readFileSync(join(root, 'site/src/components/catalog', f), 'utf8')
  const cardSource = site('ProductCard.tsx')
  const priceSource = site('PromoPrice.tsx')
  const photoSource = readFileSync(
    join(root, 'site/src/components/ui/ProductPhoto.tsx'),
    'utf8'
  )

  // Classes estruturais do cartão do site que o previewer precisa repetir.
  const cardKeys = [
    'group',
    'relative',
    'object-cover',
    'line-clamp-2',
    'leading-snug',
    'font-light',
    'pb-2',
    'p-3',
    'pr-11',
    'bottom-0',
    'right-0'
  ]
  const photoKeys = ['aspect-[3/4]']
  const priceKeys = [
    '@container',
    '@max-[13rem]:text-xs',
    '@max-[10rem]:text-[0.625rem]',
    '@max-[6.5rem]:hidden',
    '@max-[13rem]:text-base',
    '@max-[10rem]:text-sm',
    '@max-[10rem]:gap-1',
    'whitespace-nowrap'
  ]
  const tokens = (source: string) => new Set(source.match(/[^\s"'`{}]+/g) ?? [])

  it('as classes-chave existem no site e no previewer', async () => {
    const { container } = await withIntl(
      <PieceCard item={item({ promotionPrice: '59.90' })} onOpen={() => {}} />
    )
    const preview = new Set(
      [...container.querySelectorAll('[class]')].flatMap((el) =>
        el.getAttribute('class')?.split(/\s+/)
      )
    )
    for (const key of cardKeys) {
      expect(tokens(cardSource).has(key), `site: ${key}`).toBe(true)
      expect(preview.has(key), `previewer: ${key}`).toBe(true)
    }
    for (const key of photoKeys) {
      expect(tokens(photoSource).has(key), `site: ${key}`).toBe(true)
      expect(preview.has(key), `previewer: ${key}`).toBe(true)
    }
    for (const key of priceKeys) {
      expect(tokens(priceSource).has(key), `site: ${key}`).toBe(true)
      expect(preview.has(key), `previewer: ${key}`).toBe(true)
    }
  })
})

describe('PieceGrid', () => {
  it('curadoria fica fora do cartão espelhado', async () => {
    const actions: PreviewActions = {
      showControls: true,
      onMove: () => {},
      onToggleFeatured: () => {},
      onEdit: () => {},
      onOpen: () => {}
    }
    await withIntl(
      <PieceGrid
        items={[item()]}
        device="mobile"
        actions={actions}
        label="Peças"
      />
    )
    const controls = screen.getByRole('group', { name: /Controles de/ })
    const card = screen.getByRole('button', {
      name: /Ver .* como a cliente vê/
    })
    expect(card.parentElement?.contains(controls)).toBe(false)
    expect(within(controls).getAllByRole('button').length).toBeGreaterThan(0)
  })
})
