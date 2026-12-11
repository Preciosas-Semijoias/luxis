import { QualityPage } from '@/components/quality/quality-page'
import { PageShell } from '@/components/layout/page-shell'

export default function AdminQualityPage() {
  return (
    <PageShell area="admin" pageId="quality">
      <QualityPage />
    </PageShell>
  )
}
