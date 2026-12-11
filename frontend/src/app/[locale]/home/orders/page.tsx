import { AdminOrdersPage } from '@/components/orders/admin-orders-page'
import { PageShell } from '@/components/layout/page-shell'

export default function AdminOrdersRoute() {
  return (
    <PageShell area="admin" pageId="orders">
      <AdminOrdersPage />
    </PageShell>
  )
}
