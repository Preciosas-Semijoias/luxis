'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import type { Supplier } from '@/lib/api-types'
import {
  useCreateSupplier,
  useDeleteSupplier,
  useGetSuppliers,
  useUpdateSupplier
} from '@/hooks/use-suppliers'
import { useBatchesSummary } from '@/hooks/use-batches'
import { SuppliersTable } from '@/components/suppliers/suppliers-table'
import { SupplierDialog } from '@/components/suppliers/supplier-dialog'
import { SupplierDeleteDialog } from '@/components/suppliers/supplier-delete-dialog'
import { SupplierCreateDialog } from '@/components/suppliers/supplier-create-dialog'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { HeaderActions } from '@/components/layout/page-shell'
import { useCreateIntent } from '@/components/layout/command-menu'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import { SuppliersKpis } from '@/components/kpi/screens/registry-kpis'
import { KpiStripBody } from '@/components/kpi/kpi-strip'

const EMPTY: never[] = []

export function SuppliersPage() {
  const t = useTranslations('SuppliersPage')
  const tEmpty = useTranslations('EmptyStates')
  const role = useAuthStore((state) => state.user?.role)
  const canManage = can(role, 'create', 'supplier')
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(
    null
  )

  const queryClient = useQueryClient()
  const { data: suppliers, isLoading, isError, refetch } = useGetSuppliers()
  const { data: batches } = useBatchesSummary()
  const { mutate: updateSupplier } = useUpdateSupplier(queryClient)
  const { mutate: deleteSupplier } = useDeleteSupplier(queryClient)
  const { mutateAsync: createSupplier } = useCreateSupplier(queryClient)

  useCreateIntent(canManage ? () => setIsCreateDialogOpen(true) : undefined)

  const createButton = canManage ? (
    <Button size="sm" onClick={() => setIsCreateDialogOpen(true)}>
      <Plus />
      <span className="hidden sm:inline">{t('newSupplier')}</span>
    </Button>
  ) : null

  return (
    <>
      <HeaderActions>{createButton}</HeaderActions>

      <SuppliersKpis />
      <KpiStripBody>
        {isError ? (
          <div className="p-4">
            <ErrorState onRetry={() => refetch()} />
          </div>
        ) : (
          <SuppliersTable
            suppliers={suppliers ?? EMPTY}
            batches={batches ?? EMPTY}
            isLoading={isLoading}
            emptyState={
              <EmptyState
                title={tEmpty('suppliers.title')}
                description={tEmpty('suppliers.description')}
                action={createButton}
              />
            }
            onEdit={
              canManage
                ? (supplier) => {
                    setSelectedSupplier(supplier)
                    setIsDialogOpen(true)
                  }
                : undefined
            }
            onDelete={
              canManage
                ? (supplier) => {
                    setSelectedSupplier(supplier)
                    setIsDeleteDialogOpen(true)
                  }
                : undefined
            }
          />
        )}
      </KpiStripBody>

      <SupplierDialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        onSave={(id, dto) => updateSupplier({ id, dto })}
        supplier={selectedSupplier}
      />
      <SupplierDeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onDelete={(id) => deleteSupplier(id)}
        supplier={selectedSupplier}
      />
      <SupplierCreateDialog
        isOpen={isCreateDialogOpen}
        onClose={() => setIsCreateDialogOpen(false)}
        onCreate={(dto) => createSupplier(dto)}
      />
    </>
  )
}
