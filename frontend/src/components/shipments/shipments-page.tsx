'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import {
  GetOneShipmentResponse,
  UpdateShipmentStatusDto,
  useCreateShipment,
  useDeleteShipment,
  useUpdateShipment,
  useUpdateShipmentStatus
} from '@/hooks/use-shipments'
import { ShipmentsTable } from '@/components/shipments/shipments-table'
import { ShipmentDialog } from '@/components/shipments/shipments-dialog'
import { ShipmentEditStatusDialog } from '@/components/shipments/shipment-edit-status-dialog'
import { ShipmentDeleteDialog } from '@/components/shipments/shipment-delete-dialog'
import { ShipmentCreateDialog } from '@/components/shipments/shipment-create-dialog'
import { StatusChangeConfirmDialog } from '@/components/common/status-change-confirm-dialog'
import { useTranslations } from 'next-intl'
import { HeaderActions } from '@/components/layout/page-shell'
import { useCreateIntent } from '@/components/layout/command-menu'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import { ShipmentsKpis } from '@/components/kpi/screens/logistics-kpis'
import { KpiStripBody } from '@/components/kpi/kpi-strip'

type ShipmentsPageProps = {
  /** Vem da rota: o login salvo ainda não carregou no primeiro desenho. */
  isReseller?: boolean
}

export function ShipmentsPage({ isReseller = false }: ShipmentsPageProps) {
  const t = useTranslations('ShipmentsPage')
  const tEmpty = useTranslations('EmptyStates')
  const tConfirm = useTranslations('Confirm')
  const tStatuses = useTranslations('ShipmentsTable.statuses')
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [isEditStatusDialogOpen, setIsEditStatusDialogOpen] = useState(false)
  const [selectedShipment, setSelectedShipment] =
    useState<GetOneShipmentResponse | null>(null)
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    id: string
    dto: UpdateShipmentStatusDto
  } | null>(null)

  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.user?.role)

  const { mutate: updateShipment } = useUpdateShipment(queryClient)
  const { mutate: updateShipmentStatus } = useUpdateShipmentStatus(queryClient)
  const { mutate: deleteShipment } = useDeleteShipment(queryClient)
  const { mutate: createShipment } = useCreateShipment(queryClient)

  // Permissões espelham as regras do backend (lib/permissions.ts)
  const canCreate = can(role, 'create', 'shipment')
  const canEdit = can(role, 'update', 'shipment')
  const canDelete = can(role, 'delete', 'shipment')

  const pendingStatus = pendingStatusChange?.dto.status
  const effectKey =
    pendingStatus === 'DELIVERED' ||
    pendingStatus === 'CANCELLED' ||
    pendingStatus === 'APPROVED' ||
    pendingStatus === 'PENDING'
      ? pendingStatus
      : null

  useCreateIntent(canCreate ? () => setIsCreateDialogOpen(true) : undefined)

  const createButton = canCreate ? (
    <Button size="sm" onClick={() => setIsCreateDialogOpen(true)}>
      <Plus />
      <span className="hidden sm:inline">{t('newShipment')}</span>
    </Button>
  ) : null

  return (
    <>
      <HeaderActions>{createButton}</HeaderActions>

      <ShipmentsKpis />
      <KpiStripBody>
        {
          <ShipmentsTable
            isReseller={isReseller}
            emptyState={
              <EmptyState
                title={
                  isReseller
                    ? tEmpty('shipmentsReseller.title')
                    : tEmpty('shipments.title')
                }
                description={
                  isReseller
                    ? tEmpty('shipmentsReseller.description')
                    : tEmpty('shipments.description')
                }
                action={createButton}
              />
            }
            onEdit={
              canEdit
                ? (shipment) => {
                    setSelectedShipment(shipment)
                    setIsDialogOpen(true)
                  }
                : undefined
            }
            onEditStatus={
              canEdit
                ? (shipment) => {
                    setSelectedShipment(shipment)
                    setIsEditStatusDialogOpen(true)
                  }
                : undefined
            }
            onChangeStatus={
              canEdit
                ? (shipment, status) => {
                    setSelectedShipment(shipment)
                    setPendingStatusChange({ id: shipment.id, dto: { status } })
                  }
                : undefined
            }
            onDelete={
              canDelete
                ? (shipment) => {
                    setSelectedShipment(shipment)
                    setIsDeleteDialogOpen(true)
                  }
                : undefined
            }
          />
        }
      </KpiStripBody>

      <ShipmentDialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        onSave={(id, dto) => {
          updateShipment({ id, dto })
        }}
        shipment={selectedShipment}
      />
      <ShipmentEditStatusDialog
        isOpen={isEditStatusDialogOpen}
        onClose={() => setIsEditStatusDialogOpen(false)}
        onSave={(id, dto) => {
          // Antes de mudar, explica o efeito no estoque.
          setPendingStatusChange({ id, dto })
        }}
        shipment={selectedShipment}
      />
      <StatusChangeConfirmDialog
        open={pendingStatusChange !== null && effectKey !== null}
        title={tConfirm('statusChangeTitle', {
          status: effectKey ? tStatuses(effectKey) : ''
        })}
        effect={effectKey ? tConfirm(`effects.shipment.${effectKey}`) : ''}
        onCancel={() => setPendingStatusChange(null)}
        onConfirm={() => {
          if (pendingStatusChange) {
            updateShipmentStatus(pendingStatusChange)
          }
          setPendingStatusChange(null)
        }}
      />
      <ShipmentDeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onDelete={(id) => {
          deleteShipment(id)
        }}
        shipment={selectedShipment}
      />
      <ShipmentCreateDialog
        isOpen={isCreateDialogOpen}
        onClose={() => setIsCreateDialogOpen(false)}
        onCreate={(dto) => {
          createShipment(dto)
        }}
      />
    </>
  )
}
