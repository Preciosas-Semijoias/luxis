import { PageShell } from '@/components/layout/page-shell'
import { SiteSettingsForm } from '@/components/settings/site-settings-form'

export default function AdminSiteSettingsPage() {
  return (
    <PageShell area="admin" pageId="siteSettings" mode="scroll">
      <SiteSettingsForm />
    </PageShell>
  )
}
