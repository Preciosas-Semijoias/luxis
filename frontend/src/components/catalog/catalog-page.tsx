'use client'

import { useMemo, useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ProductModel } from '@/lib/api-types'
import { useCatalogCuration } from '@/hooks/use-catalog-curation'
import { useGetCategories } from '@/hooks/use-categories'
import { useGetModels } from '@/hooks/use-product-models'
import { useProductsSummary } from '@/hooks/use-products'
import { CatalogTable } from '@/components/catalog/catalog-table'
import {
  CatalogTab,
  EMPTY_FILTER,
  type CatalogFilterState
} from '@/components/catalog/preview/catalog-tab'
import { FeaturedTab } from '@/components/catalog/preview/featured-tab'
import { HiddenTab } from '@/components/catalog/preview/hidden-tab'
import { PieceTab } from '@/components/catalog/preview/piece-tab'
import type { PreviewActions } from '@/components/catalog/preview/piece-grid'
import type { Device } from '@/components/catalog/preview/site-chrome'
import { CatalogDialog } from '@/components/models/catalog-dialog'
import { ErrorState } from '@/components/ui/error-state'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { catalogHealth } from '@/lib/catalog-health'
import {
  buildSitePreview,
  homeFeatured,
  reorderGroup,
  type PreviewItem
} from '@/lib/catalog-preview'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/use-auth-store'

const EMPTY: never[] = []

/** Abas de preview: a página não rola, só o conteúdo do aparelho por dentro. */
const PREVIEW_PANE =
  'flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-3 md:p-4'
/** Abas de lista: a área abaixo da barra de abas rola normalmente. */
const LIST_PANE = 'flex min-h-0 flex-1 flex-col overflow-y-auto p-3 md:p-4'

type TabId = 'featured' | 'catalog' | 'piece' | 'hidden' | 'list'

/**
 * Catálogo do site (só ADMIN): previewer e curadoria. Mostra o site como a
 * cliente vê (mesmas regras de visibilidade e ordem), deixa reordenar,
 * destacar e resolver o que está fora do ar.
 */
export function CatalogPage() {
  const t = useTranslations('CatalogPage')
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN')
  const [tab, setTab] = useState<TabId>('featured')
  const [device, setDevice] = useState<Device>('mobile')
  const [showControls, setShowControls] = useState(true)
  const [filter, setFilter] = useState<CatalogFilterState>(EMPTY_FILTER)
  const [pieceId, setPieceId] = useState<string | undefined>()
  const [selected, setSelected] = useState<ProductModel | undefined>()
  const [isOpen, setIsOpen] = useState(false)
  const curation = useCatalogCuration()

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

  const isLoading = isLoadingCategories || isLoadingModels || isLoadingSummary
  const isError = isErrorCategories || isErrorModels

  const health = useMemo(
    () => catalogHealth(models ?? EMPTY, summary ?? EMPTY),
    [models, summary]
  )
  const preview = useMemo(
    () =>
      buildSitePreview({
        models: models ?? EMPTY,
        categories: categories ?? EMPTY,
        summary: summary ?? EMPTY
      }),
    [models, categories, summary]
  )
  const home = useMemo(() => homeFeatured(preview.visible), [preview.visible])

  if (!isAdmin) {
    return <p className="text-muted-foreground p-4 text-sm">{t('adminOnly')}</p>
  }

  const openModel = (model: ProductModel) => {
    setSelected(model)
    setIsOpen(true)
  }

  /** Move uma peça para antes/depois de outra do mesmo grupo e grava a ordem. */
  const move = (
    id: string,
    targetId: string,
    placement: 'before' | 'after'
  ) => {
    const moving = preview.visible.find((item) => item.id === id)
    if (!moving) return
    const group = preview.visible.filter(
      (item) => item.featured === moving.featured
    )
    curation.reorder(
      reorderGroup(
        group.map(({ id: groupId, sortOrder }) => ({
          id: groupId,
          sortOrder
        })),
        id,
        targetId,
        placement
      )
    )
  }

  const actions: PreviewActions = {
    showControls,
    onMove: move,
    onToggleFeatured: (item: PreviewItem) =>
      curation.setFeatured(item.model, !item.featured),
    onEdit: (item: PreviewItem) => openModel(item.model),
    onOpen: (item: PreviewItem) => {
      setPieceId(item.id)
      setTab('piece')
    }
  }

  const showDevice = tab !== 'hidden' && tab !== 'list'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {isError ? (
        <div className="p-4">
          <ErrorState
            onRetry={() => {
              refetchCategories()
              refetchModels()
            }}
          />
        </div>
      ) : isLoading ? (
        <p className="text-muted-foreground p-4 text-sm" role="status">
          {t('loading')}
        </p>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as TabId)}
          className="min-h-0 flex-1 gap-0"
        >
          {/* Barra fixa: nunca rola; no celular ela mesma rola na horizontal. */}
          <div className="bg-background scrollbar-none flex shrink-0 items-center gap-3 overflow-x-auto overflow-y-hidden border-b px-3 py-2 [scrollbar-width:none] md:justify-between md:px-4 [&::-webkit-scrollbar]:hidden">
            <TabsList aria-label={t('tabsLabel')} className="w-max shrink-0">
              {(
                [
                  ['featured', t('tabs.featured', { count: home.total })],
                  [
                    'catalog',
                    t('tabs.catalog', { count: preview.visible.length })
                  ],
                  ['piece', t('tabs.piece')],
                  [
                    'hidden',
                    t('tabs.hidden', { count: preview.hidden.length })
                  ],
                  ['list', t('tabs.list')]
                ] as const
              ).map(([id, label]) => (
                <TabsTrigger key={id} value={id} className="px-3">
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>

            {showDevice && (
              <div className="flex shrink-0 items-center gap-3">
                <div
                  role="group"
                  aria-label={t('device.label')}
                  className="bg-muted inline-flex rounded-lg p-0.5"
                >
                  {(
                    [
                      ['mobile', t('device.mobile'), Smartphone],
                      ['desktop', t('device.desktop'), Monitor]
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={device === id}
                      onClick={() => setDevice(id)}
                      className={cn(
                        'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium md:min-h-8',
                        device === id
                          ? 'bg-background shadow-sm'
                          : 'text-muted-foreground'
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                </div>
                {tab !== 'piece' && (
                  <label className="flex min-h-11 items-center gap-2 text-sm whitespace-nowrap md:min-h-8">
                    <Switch
                      checked={showControls}
                      onCheckedChange={setShowControls}
                    />
                    {t('controls.label')}
                  </label>
                )}
              </div>
            )}
          </div>

          <TabsContent value="featured" className={PREVIEW_PANE}>
            <FeaturedTab preview={preview} device={device} actions={actions} />
          </TabsContent>
          <TabsContent value="catalog" className={PREVIEW_PANE}>
            <CatalogTab
              preview={preview}
              device={device}
              actions={actions}
              filter={filter}
              onFilterChange={setFilter}
            />
          </TabsContent>
          <TabsContent value="piece" className={PREVIEW_PANE}>
            <PieceTab
              preview={preview}
              selectedId={pieceId}
              onSelect={setPieceId}
              device={device}
              onEdit={(item) => openModel(item.model)}
              onBack={() => setTab('catalog')}
            />
          </TabsContent>
          <TabsContent value="hidden" className={LIST_PANE}>
            <HiddenTab
              preview={preview}
              health={health}
              isSaving={curation.isSaving}
              onEdit={(item) => openModel(item.model)}
              onPublish={(item) => curation.publishNow(item.model)}
              onSchedule={(item, at) => curation.schedule(item.model, at)}
              onOpenModel={(id) => {
                const model = models?.find((item) => item.id === id)
                if (model) openModel(model)
              }}
            />
          </TabsContent>
          <TabsContent value="list" className={LIST_PANE}>
            <div className="flex min-h-[32rem] flex-1 flex-col">
              <CatalogTable
                models={models ?? EMPTY}
                categories={categories ?? EMPTY}
                summary={summary ?? EMPTY}
                health={health}
                isLoading={isLoading}
                onEdit={openModel}
              />
            </div>
          </TabsContent>
        </Tabs>
      )}

      <CatalogDialog
        model={selected}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      />
    </div>
  )
}
