'use client'

import { tagOf } from '@/lib/serial'
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import type { Category, Product, ProductModel } from '@/lib/api-types'
import { ProductDialog } from '@/components/products/product-dialog'
import { ProductsTable } from '@/components/products/products-table'
import { ShareCatalogButton } from '@/components/products/share-catalog-button'
import { HeaderActions } from '@/components/layout/page-shell'
import { type UpdateProductDto, useChangeProduct } from '@/hooks/use-products'
import {
  OpenOccurrenceDialog,
  type OpenOccurrenceTarget
} from '@/components/quality/open-occurrence-dialog'
import { useOpenOccurrence } from '@/hooks/use-quality'
import { useGetCategories } from '@/hooks/use-categories'
import { useGetModels } from '@/hooks/use-product-models'
import { useGetSuppliers } from '@/hooks/use-suppliers'
import { useBatchesSummary } from '@/hooks/use-batches'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/lib/i18n/navigation'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import {
  InventoryKpis,
  ProductsKpis
} from '@/components/kpi/screens/products-kpis'
import { KpiStripBody } from '@/components/kpi/kpi-strip'

const EMPTY: never[] = []

type SharedProps = {
  productModels: ProductModel[]
  categories: Category[]
  isLoading: boolean
  emptyState: React.ReactNode
}

/** Lista do admin/assistente: cruza lotes, romaneios e transferências. */
function AdminProducts({
  onEdit,
  onReportProblem,
  ...props
}: SharedProps & {
  onEdit?: (product: Product) => void
  onReportProblem?: (product: Product) => void
}) {
  const { data: batches, isLoading: isLoadingBatches } = useBatchesSummary()
  const { data: suppliers } = useGetSuppliers()
  const supplierList = useMemo(
    () => (suppliers ?? []).map((s) => ({ id: s.id, name: s.name.value })),
    [suppliers]
  )
  return (
    <ProductsTable
      variant="admin"
      {...props}
      isLoading={props.isLoading || isLoadingBatches}
      suppliers={supplierList}
      batches={batches ?? EMPTY}
      onEdit={onEdit}
      onReportProblem={onReportProblem}
    />
  )
}

export function ProductsPage() {
  const tEmpty = useTranslations('EmptyStates')
  const router = useRouter()
  const storedRole = useAuthStore((state) => state.user?.role)
  // Só confia no papel depois de montar: evita hidratação divergente e chamadas admin de revendedora.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const role = mounted ? storedRole : undefined
  const isReseller = role === 'RESELLER'
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)

  const {
    data: categories,
    isLoading: isLoadingCategories,
    isError: isErrorCategories,
    refetch: refetchCategories
  } = useGetCategories()
  const {
    data: models,
    isLoading: isLoadingModels,
    isError: isErrorModels,
    refetch: refetchModels
  } = useGetModels()
  const queryClient = useQueryClient()
  const { mutate: changeProduct } = useChangeProduct(queryClient)
  const openOccurrence = useOpenOccurrence(queryClient)
  const [problemTarget, setProblemTarget] =
    useState<OpenOccurrenceTarget | null>(null)

  const isLoading = isLoadingCategories || isLoadingModels
  const isError = isErrorCategories || isErrorModels

  if (isError) {
    return (
      <div className="p-4">
        <ErrorState
          onRetry={() => {
            refetchCategories()
            refetchModels()
          }}
        />
      </div>
    )
  }

  const shared: SharedProps = {
    productModels: models ?? EMPTY,
    categories: categories ?? EMPTY,
    isLoading,
    emptyState: isReseller ? (
      <EmptyState
        title={tEmpty('inventoryReseller.title')}
        description={tEmpty('inventoryReseller.description')}
        action={
          <Button
            className="min-h-11"
            onClick={() => router.push('/my-space/shipments')}
          >
            {tEmpty('inventoryReseller.action')}
          </Button>
        }
      />
    ) : (
      <EmptyState
        title={tEmpty('products.title')}
        description={tEmpty('products.description')}
        action={
          can(role, 'create', 'batch') ? (
            <Button
              className="min-h-11"
              onClick={() => router.push('/home/batches')}
            >
              {tEmpty('products.action')}
            </Button>
          ) : undefined
        }
      />
    )
  }

  return (
    <>
      {isReseller && (
        <HeaderActions>
          <ShareCatalogButton />
        </HeaderActions>
      )}
      {role ? isReseller ? <InventoryKpis /> : <ProductsKpis /> : null}
      <KpiStripBody>
        {!role ? null : isReseller ? (
          <ProductsTable
            variant="reseller"
            {...shared}
            onSell={
              can(role, 'create', 'sale')
                ? () => router.push('/my-space/sales/create')
                : undefined
            }
          />
        ) : (
          <AdminProducts
            {...shared}
            onEdit={
              can(role, 'update', 'product')
                ? (product) => {
                    setSelectedProduct(product)
                    setIsDialogOpen(true)
                  }
                : undefined
            }
            onReportProblem={
              can(role, 'create', 'quality')
                ? (product) =>
                    setProblemTarget({
                      id: product.id,
                      serial: tagOf(product.serialNumber.value),
                      modelName:
                        (models ?? EMPTY).find((m) => m.id === product.modelId)
                          ?.name.value ?? ''
                    })
                : undefined
            }
          />
        )}
      </KpiStripBody>

      {!isReseller && (
        <OpenOccurrenceDialog
          target={problemTarget}
          busy={openOccurrence.isPending}
          onClose={() => setProblemTarget(null)}
          onSubmit={(data) => openOccurrence.mutateAsync({ data })}
        />
      )}

      {!isReseller && (
        <ProductDialog
          product={selectedProduct}
          models={models ?? EMPTY}
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          onSave={async (id: string, dto: UpdateProductDto) => {
            changeProduct({ id, dto })
          }}
        />
      )}
    </>
  )
}
