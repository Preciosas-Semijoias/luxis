import { RecoverForm } from '@/components/account/RecoverForm'
import { AccountPage, accountMetadata } from '../../../_components/AccountPage'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props) {
  return accountMetadata((await params).locale, 'recover')
}

export default async function RecoverPage({ params }: Props) {
  const { locale } = await params
  return (
    <AccountPage locale={locale} pageKey="recover">
      <RecoverForm />
    </AccountPage>
  )
}
