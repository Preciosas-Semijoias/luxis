import { AccountView } from '@/components/account/AccountView'
import { AccountPage, accountMetadata } from '../../_components/AccountPage'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props) {
  return accountMetadata((await params).locale, 'area')
}

export default async function AccountAreaPage({ params }: Props) {
  const { locale } = await params
  return (
    <AccountPage locale={locale} pageKey="area" wide>
      <AccountView />
    </AccountPage>
  )
}
