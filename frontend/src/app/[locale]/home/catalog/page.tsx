import { CatalogPage } from '@/components/catalog/catalog-page'
import { PageShell } from '@/components/layout/page-shell'

export default function AdminCatalogRoute() {
  return (
    <PageShell area="admin" pageId="catalog">
      <CatalogPage />
    </PageShell>
  )
}
