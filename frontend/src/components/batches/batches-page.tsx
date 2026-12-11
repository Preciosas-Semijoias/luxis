'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { type GetOneBatchResponse, useDeleteBatch } from '@/hooks/use-batches'
import { BatchesTable } from '@/components/batches/batches-table'
import {
  OpenOccurrenceDialog,
  type OpenOccurrenceTarget
} from '@/components/quality/open-occurrence-dialog'
import { useOpenOccurrence } from '@/hooks/use-quality'
import { BatchDeleteDialog } from '@/components/batches/batch-delete-dialog'
import { HeaderActions } from '@/components/layout/page-shell'
import { useCreateIntent } from '@/components/layout/command-menu'
import { useRouter } from '@/lib/i18n/navigation'
import { BatchesKpis } from '@/components/kpi/screens/logistics-kpis'
import { KpiStripBody } from '@/components/kpi/kpi-strip'

export function BatchesPage() {
  const t = useTranslations('BatchesPage')
  const tEmpty = useTranslations('EmptyStates')
  const role = useAuthStore((state) => state.user?.role)
  const canCreate = can(role, 'create', 'batch')
  const canDelete = can(role, 'delete', 'batch')
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [selectedBatch, setSelectedBatch] =
    useState<GetOneBatchResponse | null>(null)

  const queryClient = useQueryClient()
  const { mutate: deleteBatch } = useDeleteBatch(queryClient)
  const openOccurrence = useOpenOccurrence(queryClient)
  const canReport = can(role, 'create', 'quality')
  const [problemTarget, setProblemTarget] =
    useState<OpenOccurrenceTarget | null>(null)
  const router = useRouter()

  const goToCreate = () => router.push('/home/batches/create')
  useCreateIntent(canCreate ? goToCreate : undefined)

  return (
    <>
      <HeaderActions>
        {canCreate && (
          <Button size="sm" onClick={goToCreate}>
            <Plus />
            <span className="hidden sm:inline">{t('newBatch')}</span>
          </Button>
        )}
      </HeaderActions>

      <BatchesKpis />
      <KpiStripBody>
        {
          <BatchesTable
            emptyState={
              <EmptyState
                title={tEmpty('batches.title')}
                description={tEmpty('batches.description')}
                action={
                  canCreate ? (
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={() => router.push('/home/suppliers')}
                      >
                        {tEmpty('batches.suppliers')}
                      </Button>
                      <Button className="min-h-11" onClick={goToCreate}>
                        <Plus />
                        {tEmpty('batches.newBatch')}
                      </Button>
                    </div>
                  ) : undefined
                }
              />
            }
            onDelete={
              canDelete
                ? (batch) => {
                    setSelectedBatch(batch)
                    setIsDeleteDialogOpen(true)
                  }
                : undefined
            }
            onReportProblem={canReport ? setProblemTarget : undefined}
          />
        }
      </KpiStripBody>

      {canReport && (
        <OpenOccurrenceDialog
          target={problemTarget}
          busy={openOccurrence.isPending}
          onClose={() => setProblemTarget(null)}
          onSubmit={(data) => openOccurrence.mutateAsync({ data })}
        />
      )}

      <BatchDeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onDelete={(id) => deleteBatch(id)}
        batch={selectedBatch}
      />
    </>
  )
}
