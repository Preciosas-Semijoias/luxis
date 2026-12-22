import { ShipmentsPage } from '@/components/shipments/shipments-page'
import { PageShell } from '@/components/layout/page-shell'

export default function ResellerShipmentsPage() {
  return (
    <PageShell area="reseller" pageId="shipments" helpTopic="shipments">
      <ShipmentsPage isReseller />
    </PageShell>
  )
}
