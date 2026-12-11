import { SignUpFlow } from '@/components/account/SignUpFlow'
import { AccountPage, accountMetadata } from '../../../_components/AccountPage'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props) {
  return accountMetadata((await params).locale, 'create')
}

export default async function CreateAccountPage({ params }: Props) {
  const { locale } = await params
  return (
    <AccountPage locale={locale} pageKey="create">
      <SignUpFlow />
    </AccountPage>
  )
}
