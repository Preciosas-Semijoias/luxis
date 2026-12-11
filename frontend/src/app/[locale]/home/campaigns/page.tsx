import { AdminCampaignsPage } from '@/components/campaigns/admin-campaigns-page'
import { PageShell } from '@/components/layout/page-shell'

export default function AdminCampaignsRoute() {
  return (
    <PageShell area="admin" pageId="campaigns">
      <AdminCampaignsPage />
    </PageShell>
  )
}
