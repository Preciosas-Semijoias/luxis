import { MyOrdersPage } from '@/components/orders/my-orders-page'
import { PageShell } from '@/components/layout/page-shell'

export default function ResellerOrdersRoute() {
  return (
    <PageShell area="reseller" pageId="orders" mode="scroll">
      <MyOrdersPage />
    </PageShell>
  )
}
