'use client'

import { useMemo, useState } from 'react'
import { PackagePlus, Tags } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import type { ProductModel } from '@/lib/api-types'
import { useGetCategories } from '@/hooks/use-categories'
import {
  type UpdateModelDto,
  useChangeProductModel,
  useGetModels,
  useModelPrices
} from '@/hooks/use-product-models'
import { useProductsSummary } from '@/hooks/use-products'
import { ModelsTable } from '@/components/models/models-table'
import { priceRangeOf } from '@/components/models/model-prices'
import { ModelDialog } from '@/components/models/model-dialog'
import { ModelDeleteDialog } from '@/components/models/model-delete-dialog'
import { CatalogDialog } from '@/components/models/catalog-dialog'
import { CatalogHealthReport } from '@/components/models/catalog-health'
import { CategoriesDialog } from '@/components/models/categories-dialog'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { HeaderMenuItem } from '@/components/layout/header-menu'
import { HeaderActions } from '@/components/layout/page-shell'
import { catalogHealth } from '@/lib/catalog-health'
import { useRouter } from '@/lib/i18n/navigation'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import { ModelsKpis } from '@/components/kpi/screens/registry-kpis'
import { KpiStripBody } from '@/components/kpi/kpi-strip'

const EMPTY: never[] = []

export function ModelsPage() {
  const t = useTranslations('ModelsPage')
  const tEmpty = useTranslations('EmptyStates')
  const router = useRouter()
  const role = useAuthStore((state) => state.user?.role)
  const queryClient = useQueryClient()
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isCategoriesOpen, setIsCategoriesOpen] = useState(false)
  const [isCatalogOpen, setIsCatalogOpen] = useState(false)
  const [selectedModel, setSelectedModel] = useState<ProductModel | undefined>(
    undefined
  )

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
  const { data: summary, isLoading: isLoadingSummary } = useProductsSummary()
  // Detalhe de preços (com lote e fornecedor): só admin e assistente; a revendedora nem pede.
  const canSeePrices = role === 'ADMIN' || role === 'ASSISTANT'
  const { data: prices } = useModelPrices(canSeePrices)

  const { mutateAsync: changeProductModel } = useChangeProductModel(queryClient)

  // Publicação no catálogo é só do admin (o backend também nega aos demais)
  const isAdmin = role === 'ADMIN'
  const health = useMemo(
    () =>
      isAdmin && models && summary ? catalogHealth(models, summary) : null,
    [isAdmin, models, summary]
  )
  const openCatalog = (model: ProductModel) => {
    setSelectedModel(model)
    setIsCatalogOpen(true)
  }

  const canCreateBatch = can(role, 'create', 'batch')
  const isLoading = isLoadingCategories || isLoadingModels || isLoadingSummary
  const isError = isErrorCategories || isErrorModels

  const registerBatchButton = canCreateBatch ? (
    <Button size="sm" onClick={() => router.push('/home/batches/create')}>
      <PackagePlus />
      <span className="hidden sm:inline">{tEmpty('models.action')}</span>
    </Button>
  ) : null

  return (
    <>
      <HeaderActions>
        <Button
          size="sm"
          variant="outline"
          className="hidden md:inline-flex"
          onClick={() => setIsCategoriesOpen(true)}
        >
          <Tags />
          <span className="hidden sm:inline">{t('categories')}</span>
        </Button>
        {registerBatchButton}
      </HeaderActions>
      <HeaderMenuItem
        icon={Tags}
        label={t('categories')}
        onSelect={() => setIsCategoriesOpen(true)}
      />

      <ModelsKpis />
      <KpiStripBody>
        {isError ? (
          <div className="p-4">
            <ErrorState
              onRetry={() => {
                refetchCategories()
                refetchModels()
              }}
            />
          </div>
        ) : (
          <>
            {health && !isLoading && (
              <CatalogHealthReport
                health={health}
                onOpenModel={(id) => {
                  const model = models?.find((item) => item.id === id)
                  if (model) openCatalog(model)
                }}
              />
            )}
            <ModelsTable
              models={models ?? EMPTY}
              categories={categories ?? EMPTY}
              summary={summary ?? EMPTY}
              prices={canSeePrices ? (prices ?? EMPTY) : undefined}
              isLoading={isLoading}
              emptyState={
                <EmptyState
                  title={tEmpty('models.title')}
                  description={tEmpty('models.description')}
                  action={registerBatchButton}
                />
              }
              onCatalog={isAdmin ? openCatalog : undefined}
              onEdit={
                can(role, 'update', 'model')
                  ? (model) => {
                      setSelectedModel(model)
                      setIsDialogOpen(true)
                    }
                  : undefined
              }
              onDelete={
                can(role, 'delete', 'model')
                  ? (model) => {
                      setSelectedModel(model)
                      setIsDeleteDialogOpen(true)
                    }
                  : undefined
              }
            />
          </>
        )}
      </KpiStripBody>

      <ModelDialog
        model={selectedModel}
        categories={categories ?? EMPTY}
        priceRange={priceRangeOf(
          prices?.find((p) => p.modelId === selectedModel?.id)
        )}
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        models={models}
        onSave={async (id: string, dto: UpdateModelDto) => {
          await changeProductModel({ id, dto })
        }}
      />

      {isAdmin && (
        <CatalogDialog
          model={selectedModel}
          isOpen={isCatalogOpen}
          onClose={() => setIsCatalogOpen(false)}
        />
      )}

      <ModelDeleteDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        modelId={selectedModel?.id || ''}
      />

      <CategoriesDialog
        isOpen={isCategoriesOpen}
        onClose={() => setIsCategoriesOpen(false)}
        categories={categories ?? EMPTY}
        models={models ?? EMPTY}
        canCreate={can(role, 'create', 'category')}
        canUpdate={can(role, 'update', 'category')}
      />
    </>
  )
}
