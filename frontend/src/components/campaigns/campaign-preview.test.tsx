import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { emptyCampaignValues } from '@/lib/campaigns'
import { CampaignPreview } from './campaign-preview'

const createUrl = vi.fn()
vi.mock('@/api/campaigns/campaigns', () => ({
  createCampaignImageUploadUrl: (...a: unknown[]) => createUrl(...a)
}))
vi.mock('@/api/product-models/product-models', () => ({
  createProductModelImageUploadUrl: vi.fn()
}))
vi.mock('@/lib/resize-image', () => ({
  resizeToJpeg: async () => new File(['j'], 'photo.jpg', { type: 'image/jpeg' })
}))
vi.mock('@/hooks/use-campaigns', () => ({
  useCampaignPalettes: () => ({
    data: [
      {
        key: 'padrao',
        label: 'Padrão',
        tokens: { primary: '#3c7170', secondary: '#cfe8e7' }
      },
      {
        key: 'vinho',
        label: 'Vinho',
        tokens: {
          primary: '#aa1122',
          secondary: '#bbccdd',
          primaryHover: '#880011'
        }
      }
    ]
  })
}))

const messages = await loadMessages('pt')
const PUBLIC =
  'https://cdn.example/campaigns/3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b.webp'
const IMG = { desktopImageUrl: PUBLIC, mobileImageUrl: PUBLIC }

beforeEach(() => {
  createUrl.mockReset().mockResolvedValue({
    status: 200,
    data: {
      url: 'https://b.s3.amazonaws.com',
      fields: { key: 'k' },
      key: 'k',
      publicUrl: PUBLIC,
      expiresAt: 1,
      medium: { url: 'https://b.s3.amazonaws.com', fields: {} },
      thumb: { url: 'https://b.s3.amazonaws.com', fields: {} }
    }
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204 }))
})

function setup(
  over: Partial<ReturnType<typeof emptyCampaignValues>> = {},
  props: Partial<React.ComponentProps<typeof CampaignPreview>> = {}
) {
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <CampaignPreview
        draft={{
          ...emptyCampaignValues(),
          title: 'Natal brilhante',
          subtitle: 'Presentes',
          ...over
        }}
        device="desktop"
        {...props}
      />
    </NextIntlClientProvider>
  )
}

describe('CampaignPreview', () => {
  it('reflete textos do rascunho e a paleta por variáveis do contêiner', () => {
    setup({ palette: 'vinho', homeTitle: 'Home de Natal' })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Natal brilhante' })
    ).toBeInTheDocument()
    expect(screen.getByText('Presentes')).toBeInTheDocument()
    const root = screen.getByTestId('campaign-preview')
    expect(root.style.getPropertyValue('--color-site-primary')).toBe('#aa1122')
    expect(root.style.getPropertyValue('--color-site-primary-hover')).toBe(
      '#880011'
    )
  })

  it('página Início mostra só o bloco da home; Catálogo, o cabeçalho e a vitrine', () => {
    const home = setup({ homeTitle: 'Home de Natal' }, { page: 'home' })
    expect(screen.getByText('Home de Natal')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.queryByTestId('catalog-sample')).toBeNull()
    home.unmount()
    setup({ homeTitle: 'Home de Natal' }, { page: 'catalog' })
    expect(screen.queryByText('Home de Natal')).toBeNull()
    expect(screen.getByTestId('catalog-sample')).toBeInTheDocument()
  })

  it('a página Catálogo é a padrão e mostra busca, categorias e cartões', () => {
    setup()
    const sample = screen.getByTestId('catalog-sample')
    expect(
      within(sample).getByRole('textbox', { name: 'Buscar' })
    ).toBeInTheDocument()
    expect(within(sample).getAllByRole('listitem').length).toBeGreaterThan(2)
    expect(within(sample).getAllByTestId('sample-card')).toHaveLength(8)
  })

  it('a vitrine usa 4 colunas no computador e 2 no celular', () => {
    const d = setup()
    expect(
      d.container.querySelector('[data-testid="sample-grid"]')
    ).toHaveClass('grid-cols-4')
    d.unmount()
    const m = setup({}, { device: 'mobile' })
    expect(
      m.container.querySelector('[data-testid="sample-grid"]')
    ).toHaveClass('grid-cols-2')
  })

  it('a vitrine usa as cores da paleta (variáveis do tema)', () => {
    setup()
    const card = screen.getAllByTestId('sample-card')[0]
    expect(card.innerHTML).toMatch(/site-primary/)
  })

  it('campos vazios da home mostram o padrão', () => {
    setup({}, { page: 'home' })
    expect(
      screen.getByText('Semijoias para o seu brilho de todo dia')
    ).toBeInTheDocument()
  })

  it('banner: imagem inteira (contain) na altura escolhida para cada aparelho', () => {
    const over = { headerMode: 'BANNER' as const, ...IMG }
    const desktop = setup({ ...over, desktopHeight: 300, mobileHeight: 200 })
    const dBox = screen.getByTestId('drop-desktopImageUrl')
    expect(dBox.style.height).toBe('300px')
    expect(dBox.className).not.toMatch(/aspect-/)
    expect(dBox.querySelector('img')?.className).toContain('object-contain')
    desktop.unmount()
    setup(
      { ...over, desktopHeight: 300, mobileHeight: 200 },
      { device: 'mobile' }
    )
    expect(screen.getByTestId('drop-mobileImageUrl').style.height).toBe('200px')
  })

  it('hero: imagem inteira na altura escolhida', () => {
    setup({
      headerMode: 'HERO',
      heroSide: 'LEFT',
      ...IMG,
      desktopHeight: 500,
      mobileHeight: 260
    })
    const box = screen.getByTestId('drop-desktopImageUrl')
    expect(box.style.height).toBe('500px')
    expect(box.querySelector('img')?.className).toContain('object-contain')
  })

  it('HERO à direita põe a imagem por último no desktop', () => {
    const { container } = setup({
      headerMode: 'HERO',
      heroSide: 'RIGHT',
      ...IMG
    })
    expect(container.querySelector('.order-last')).not.toBeNull()
  })

  it('soltar um arquivo sobre a imagem do cabeçalho envia e informa o campo', async () => {
    const onImageDrop = vi.fn()
    setup({ headerMode: 'BANNER', ...IMG }, { onImageDrop })
    await act(async () => {
      fireEvent.drop(screen.getByTestId('drop-desktopImageUrl'), {
        dataTransfer: {
          files: [new File(['x'], 'a.webp', { type: 'image/webp' })]
        }
      })
    })
    await waitFor(() =>
      expect(onImageDrop).toHaveBeenCalledWith('desktopImageUrl', PUBLIC)
    )
    expect(createUrl).toHaveBeenCalledWith({ contentType: 'image/jpeg' })
  })

  it('soltar sobre a imagem da home atualiza o campo da home do aparelho', async () => {
    const onImageDrop = vi.fn()
    setup({}, { onImageDrop, device: 'mobile', page: 'home' })
    await act(async () => {
      fireEvent.drop(screen.getByTestId('drop-homeMobileImageUrl'), {
        dataTransfer: {
          files: [new File(['x'], 'a.webp', { type: 'image/webp' })]
        }
      })
    })
    await waitFor(() =>
      expect(onImageDrop).toHaveBeenCalledWith('homeMobileImageUrl', PUBLIC)
    )
  })

  it('tipo inválido: erro sobre a área e nenhuma rede', async () => {
    const onImageDrop = vi.fn()
    setup({ headerMode: 'BANNER', ...IMG }, { onImageDrop })
    await act(async () => {
      fireEvent.drop(screen.getByTestId('drop-desktopImageUrl'), {
        dataTransfer: {
          files: [new File(['x'], 'a.gif', { type: 'image/gif' })]
        }
      })
    })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(createUrl).not.toHaveBeenCalled()
    expect(onImageDrop).not.toHaveBeenCalled()
  })
})

describe('paridade de classes com o CampaignHeader do site', () => {
  const root = join(__dirname, '../../../..')
  const siteSource = readFileSync(
    join(root, 'site/src/components/campaign/CampaignHeader.tsx'),
    'utf8'
  )
  // Sem o prefixo de breakpoint: o previewer escolhe a variante pelo aparelho.
  const siteTokens = new Set(
    (siteSource.match(/[^\s"'`{}]+/g) ?? []).map((t) =>
      t.replace(/^(sm|lg):/, '')
    )
  )
  const keys = [
    'object-contain',
    'object-center',
    'order-last',
    'grid',
    'items-center',
    'gap-8',
    'inset-0',
    'overflow-hidden',
    'text-4xl',
    'text-5xl',
    'font-semibold',
    'max-w-prose',
    'text-lg',
    'py-12',
    'py-24',
    'py-8',
    'py-16'
  ]

  it('as classes-chave existem no site e no previewer (nos três modos e nos dois aparelhos)', () => {
    const seen = new Set<string>()
    const collect = (c: HTMLElement) =>
      c.querySelectorAll('[class]').forEach((el) =>
        el
          .getAttribute('class')
          ?.split(/\s+/)
          .forEach((k) => seen.add(k))
      )
    for (const device of ['desktop', 'mobile'] as const) {
      for (const over of [
        { headerMode: 'TEXT' as const },
        { headerMode: 'BANNER' as const, ...IMG },
        { headerMode: 'HERO' as const, heroSide: 'RIGHT' as const, ...IMG }
      ]) {
        const { container, unmount } = setup(over, { device })
        collect(container)
        unmount()
      }
    }
    for (const key of keys) {
      expect(siteTokens.has(key), `site: ${key}`).toBe(true)
      expect(seen.has(key), `previewer: ${key}`).toBe(true)
    }
  })
})
