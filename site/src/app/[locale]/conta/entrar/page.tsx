import { LoginForm } from '@/components/account/LoginForm'
import { AccountPage, accountMetadata } from '../../../_components/AccountPage'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props) {
  return accountMetadata((await params).locale, 'login')
}

export default async function LoginPage({ params }: Props) {
  const { locale } = await params
  return (
    <AccountPage locale={locale} pageKey="login">
      <LoginForm />
    </AccountPage>
  )
}
