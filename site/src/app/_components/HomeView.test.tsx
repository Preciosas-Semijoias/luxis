// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PublicCatalogItemDto } from '@/api/model'
import { CartDrawersProvider } from '@/components/cart/CartDrawers'
import { CartProvider } from '@/components/cart/CartProvider'
import { renderIntl } from '@/components/test-utils'
import { HomeView } from './HomeView'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))

afterEach(cleanup)

const item = {
  slug: 'anel',
  name: 'Anel Teste',
  price: 84.9,
  category: { name: 'Anéis' },
  images: []
} as unknown as PublicCatalogItemDto

describe('HomeView', () => {
  it('os destaques usam o mesmo cartão do catálogo (coração e botão de adicionar)', () => {
    renderIntl(
      <CartProvider>
        <CartDrawersProvider>
          <HomeView
            items={[item]}
            whatsappUrl={null}
            instagramUrl="https://instagram.com/x"
            signupUrl="/revendedoras"
          />
        </CartDrawersProvider>
      </CartProvider>
    )
    expect(
      screen.getByRole('button', { name: /Favoritar Anel Teste/ })
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: /Adicionar/ })).toBeTruthy()
  })

  it('destaques, favoritar e WhatsApp ficam marcados como só do site geral', () => {
    renderIntl(
      <CartProvider>
        <CartDrawersProvider>
          <HomeView
            items={[item]}
            whatsappUrl="https://wa.me/5500000000000"
            instagramUrl="https://instagram.com/x"
            signupUrl="/revendedoras"
          />
        </CartDrawersProvider>
      </CartProvider>
    )
    const general = (element: Element) => element.closest('[data-general-only]')
    expect(
      general(screen.getByRole('list', { name: 'Peças em destaque' }))
    ).not.toBeNull()
    expect(
      screen
        .getByRole('button', { name: /Favoritar Anel Teste/ })
        .hasAttribute('data-general-only')
    ).toBe(true)
    const whatsapp = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.includes('wa.me'))
    expect(whatsapp).toHaveLength(2)
    for (const link of whatsapp) expect(general(link)).not.toBeNull()
    expect(
      general(screen.getByRole('link', { name: 'Seguir no Instagram' }))
    ).not.toBeNull()
  })

  it('a frase do WhatsApp do texto de abertura é só do site geral', () => {
    const { container } = renderIntl(
      <CartProvider>
        <CartDrawersProvider>
          <HomeView
            items={[]}
            whatsappUrl={null}
            instagramUrl="https://instagram.com/x"
            signupUrl="/revendedoras"
          />
        </CartDrawersProvider>
      </CartProvider>
    )
    // numa cópia: o React não desmonta nós removidos à mão
    const inLink = container.cloneNode(true) as HTMLElement
    for (const node of inLink.querySelectorAll('[data-general-only]')) {
      node.remove()
    }
    expect(inLink.textContent).toContain('Escolha com calma.')
    expect(inLink.textContent).not.toMatch(/whatsapp/i)
  })

  describe('bloco da campanha', () => {
    const ID = '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b'
    const render = (home: object | undefined) =>
      renderIntl(
        <CartProvider>
          <CartDrawersProvider>
            <HomeView
              items={[]}
              whatsappUrl={null}
              instagramUrl="https://instagram.com/x"
              signupUrl="/revendedoras"
              campaignHome={home as never}
            />
          </CartDrawersProvider>
        </CartProvider>
      )

    it('sem campanha mantém o título e o texto padrão', () => {
      render(undefined)
      expect(
        screen.getByRole('heading', {
          level: 1,
          name: 'Semijoias para o seu brilho de todo dia'
        })
      ).toBeTruthy()
    })

    it('usa título, texto e imagem da campanha quando existem', () => {
      const { container } = render({
        title: 'Natal na Preciosas',
        text: 'Brilho para a ceia',
        desktopImage: `http://localhost:4010/campaigns/${ID}.webp`,
        mobileImage: null
      })
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      expect(
        screen.getByRole('heading', { level: 1, name: 'Natal na Preciosas' })
      ).toBeTruthy()
      expect(screen.getByText('Brilho para a ceia')).toBeTruthy()
      expect(container.innerHTML).toContain(ID)
    })

    it('campos vazios caem no padrão, campo a campo', () => {
      const { container } = render({
        title: null,
        text: 'Só o texto',
        desktopImage: null,
        mobileImage: null
      })
      expect(
        screen.getByRole('heading', {
          level: 1,
          name: 'Semijoias para o seu brilho de todo dia'
        })
      ).toBeTruthy()
      expect(screen.getByText('Só o texto')).toBeTruthy()
      expect(container.innerHTML).not.toContain('campaigns/')
    })

    it('imagem fora de campaigns/ é ignorada', () => {
      const { container } = render({
        title: null,
        text: null,
        desktopImage: 'https://evil.com/x.png',
        mobileImage: null
      })
      expect(container.innerHTML).not.toContain('evil.com')
    })
  })
})
