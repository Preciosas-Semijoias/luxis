import { useTranslations } from 'next-intl'
import type { PublicCampaignDto, PublicCatalogCategoryDto } from '@/api/model'
import { Button } from '@/components/ui/Button'
import { CategoryChip } from '@/components/ui/CategoryChip'
import { Container, Section } from '@/components/ui/Container'
import { PageHeader } from '../../app/_components/PageHeader'
import {
  CATALOG_PAGE_SIZE,
  type CatalogParams,
  catalogHref,
  MAX_QUERY_LENGTH,
  totalPages
} from '../../app/_lib/catalog-params'
import type { CatalogPageResult } from '../../app/_lib/catalog-data'
import { ProductCard } from './ProductCard'

type CatalogViewProps = {
  params: CatalogParams
  categories: PublicCatalogCategoryDto[]
  result: CatalogPageResult
  instagramUrl: string
  // Campanha ativa (cabecalho proprio); ausente = cabecalho padrao.
  campaign?: PublicCampaignDto | null
  // Listagem a que filtros, busca e paginação apontam (`/r/<código>` no link).
  base?: string
  // Primeiro nome da revendedora dona do link.
  ownerName?: string
}

function Filters({
  params,
  categories,
  base
}: Pick<CatalogViewProps, 'params' | 'categories'> & { base: string }) {
  const t = useTranslations('Catalog')
  const tc = useTranslations('Category')
  const filtered = !!params.q || !!params.category || !!params.campanha

  return (
    // Fica fixo logo abaixo do cabeçalho (h-16) ao rolar. No celular só a busca
    // (grupo input + botão) fica fixa; as categorias rolam com a página.
    <div className="flex flex-col gap-4 max-sm:contents sm:sticky sm:top-16 sm:z-30 sm:-mx-6 sm:bg-white sm:px-6 sm:py-3 lg:-mx-8 lg:px-8">
      <form
        method="get"
        action={base}
        role="search"
        className="max-sm:sticky max-sm:top-16 max-sm:z-30 max-sm:-mx-4 max-sm:bg-white max-sm:px-4 max-sm:py-2 flex gap-0 sm:gap-2"
      >
        {params.category && (
          <input type="hidden" name="category" value={params.category} />
        )}
        {params.campanha && (
          <input type="hidden" name="campanha" value={params.campanha} />
        )}
        <label htmlFor="catalogo-q" className="sr-only">
          {t('searchLabel')}
        </label>
        <input
          id="catalogo-q"
          type="search"
          name="q"
          defaultValue={params.q}
          maxLength={MAX_QUERY_LENGTH}
          placeholder={t('searchPlaceholder')}
          className="min-h-11 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-4 text-base text-text placeholder:text-muted max-sm:rounded-r-none"
        />
        <Button type="submit" className="max-sm:rounded-l-none max-sm:px-4">
          {t('searchSubmit')}
        </Button>
      </form>

      {categories.length > 0 && (
        <nav aria-label={tc('listLabel')}>
          <ul className="flex flex-wrap gap-2">
            <li>
              <CategoryChip
                href={catalogHref(
                  { q: params.q, campanha: params.campanha },
                  base
                )}
                active={!params.category}
              >
                {t('allCategories')}
              </CategoryChip>
            </li>
            {categories.map((category) => (
              <li key={category.id}>
                <CategoryChip
                  href={catalogHref(
                    {
                      category: category.id,
                      q: params.q,
                      campanha: params.campanha
                    },
                    base
                  )}
                  active={params.category === category.id}
                >
                  {category.name}
                </CategoryChip>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {filtered && (
        <div>
          <Button href={base} variant="ghost" size="sm">
            {t('clearFilters')}
          </Button>
        </div>
      )}
    </div>
  )
}

function Pagination({
  params,
  total,
  base
}: {
  params: CatalogParams
  total: number
  base: string
}) {
  const t = useTranslations('Catalog')
  const pages = totalPages(total, CATALOG_PAGE_SIZE)
  if (pages <= 1) return null
  const current = Math.min(params.page, pages)

  return (
    <nav
      aria-label={t('paginationLabel')}
      className="mt-8 flex flex-wrap items-center justify-center gap-3"
    >
      {current > 1 && (
        <Button
          href={catalogHref({ ...params, page: current - 1 }, base)}
          variant="secondary"
          rel="prev"
        >
          {t('previousPage')}
        </Button>
      )}
      <span className="text-sm text-muted">
        {t('pageOf', { page: current, total: pages })}
      </span>
      {current < pages && (
        <Button
          href={catalogHref({ ...params, page: current + 1 }, base)}
          variant="secondary"
          rel="next"
        >
          {t('nextPage')}
        </Button>
      )}
    </nav>
  )
}

function Notice({
  title,
  text,
  instagramUrl,
  clearHref
}: {
  title: string
  text: string
  // Sem ele, não há botão do Instagram (link da revendedora).
  instagramUrl?: string
  // Com endereço, oferece limpar os filtros.
  clearHref?: string
}) {
  const t = useTranslations('Catalog')
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 py-10 text-center"
    >
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="max-w-prose text-muted">{text}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        {clearHref && (
          <Button href={clearHref} variant="secondary">
            {t('clearFilters')}
          </Button>
        )}
        {instagramUrl && (
          <Button href={instagramUrl} data-general-only>
            {t('instagramCta')}
          </Button>
        )}
      </div>
    </div>
  )
}

export function CatalogView({
  params,
  categories,
  result,
  instagramUrl,
  campaign,
  base = '/catalogo',
  ownerName
}: CatalogViewProps) {
  const t = useTranslations('Catalog')
  const ownerTitle = ownerName && t('ownerTitle', { name: ownerName })
  // No link da revendedora não se oferece o contato da administração.
  const inLink = base !== '/catalogo'

  return (
    <>
      <PageHeader
        title={(!campaign && ownerTitle) || t('title')}
        lead={t('lead')}
        campaign={campaign}
      />
      <Section className="pt-6 sm:pt-8 bg-white">
        <Container className="flex flex-col gap-6">
          {campaign && ownerTitle && (
            <p className="text-lg font-medium text-primary">{ownerTitle}</p>
          )}
          <Filters params={params} categories={categories} base={base} />

          {!result.ok ? (
            <Notice
              title={t('errorTitle')}
              text={t(inLink ? 'linkErrorText' : 'errorText')}
              instagramUrl={inLink ? undefined : instagramUrl}
            />
          ) : result.data.items.length === 0 ? (
            <Notice
              title={t('emptyTitle')}
              text={t(inLink ? 'linkEmptyText' : 'emptyText')}
              instagramUrl={inLink ? undefined : instagramUrl}
              clearHref={base}
            />
          ) : (
            <div>
              <p className="mb-4 text-sm text-muted" aria-live="polite">
                {t('resultCount', { count: result.data.total })}
              </p>
              <ul
                aria-label={t('listLabel')}
                className="grid grid-cols-2 gap-4 lg:grid-cols-4"
              >
                {result.data.items.map((item, index) => (
                  <ProductCard
                    key={item.slug}
                    item={item}
                    priority={index < 2}
                  />
                ))}
              </ul>
              <Pagination
                params={params}
                total={result.data.total}
                base={base}
              />
            </div>
          )}
        </Container>
      </Section>
    </>
  )
}
