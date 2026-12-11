'use client'

import { useTranslations } from 'next-intl'
import { CustomersPage } from '@/components/customers/customers-page'
import { useAuthStore } from '@/stores/use-auth-store'

/**
 * Clientes (administração e assistente): todas as clientes, só leitura.
 * Revendedora não vê a página (o backend também só devolve a carteira dela).
 */
export function AdminCustomersPage() {
  const t = useTranslations('AdminCustomers')
  const allowed = useAuthStore(
    (state) => state.user?.role === 'ADMIN' || state.user?.role === 'ASSISTANT'
  )

  if (!allowed) {
    return <p className="text-muted-foreground p-4 text-sm">{t('adminOnly')}</p>
  }
  return <CustomersPage readOnly />
}
