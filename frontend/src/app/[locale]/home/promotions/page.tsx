import { PageShell } from '@/components/layout/page-shell'
import { AdminPromotionsPage } from '@/components/promotions/admin-promotions-page'

export default function AdminPromotionsRoute() {
  return (
    <PageShell area="admin" pageId="promotions">
      <AdminPromotionsPage />
    </PageShell>
  )
}
