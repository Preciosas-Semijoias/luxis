import { AdminCustomersPage } from '@/components/customers/admin-customers-page'
import { PageShell } from '@/components/layout/page-shell'

export default function AdminCustomersRoute() {
  return (
    <PageShell area="admin" pageId="customers">
      <AdminCustomersPage />
    </PageShell>
  )
}
