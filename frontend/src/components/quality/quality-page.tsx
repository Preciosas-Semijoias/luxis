'use client'

import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Plus, ShieldOff } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type {
  QualityOccurrenceDto,
  SupplierDispatchDto,
  SupplierQualityDto
} from '@/api/model'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { HeaderActions } from '@/components/layout/page-shell'
import { DispatchCreateDialog } from '@/components/quality/dispatch-dialog'
import { DispatchesTable } from '@/components/quality/dispatches-table'
import { OccurrencesTable } from '@/components/quality/occurrences-table'
import { QualityConfirmDialog } from '@/components/quality/confirm-dialog'
import { SupplierSummary } from '@/components/quality/supplier-summary'
import {
  useCancelOccurrence,
  useCreateDispatch,
  useDiscardOccurrence,
  useQualityOccurrences,
  useSupplierDispatches,
  useSupplierQuality
} from '@/hooks/use-quality'
import { useGetSuppliers } from '@/hooks/use-suppliers'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import { OPEN_RECORD_EVENT } from '@/components/layout/command-menu'

/**
 * Tela de Qualidade (ADMIN e ASSISTANT). Quem não tem acesso vê um aviso e
 * nenhuma API é chamada: o conteúdo (e seus hooks) só monta depois da checagem.
 */
export function QualityPage() {
  const t = useTranslations('QualityPage')
  const storedRole = useAuthStore((state) => state.user?.role)
  // Só confia no papel depois de montar: evita hidratação divergente e chamadas de quem não pode.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const role = mounted ? storedRole : undefined

  if (!mounted) return null
  if (!can(role, 'read', 'quality')) {
    return (
      <EmptyState
        icon={ShieldOff}
        title={t('noAccessTitle')}
        description={t('noAccessDescription')}
      />
    )
  }
  return <QualityContent />
}

const PANE = 'flex min-h-0 flex-1 flex-col'
const EMPTY_OCCURRENCES: QualityOccurrenceDto[] = []
const EMPTY_DISPATCHES: SupplierDispatchDto[] = []
const EMPTY_SUPPLIERS: SupplierQualityDto[] = []

function QualityContent() {
  const t = useTranslations('QualityPage')
  const tOcc = useTranslations('QualityOccurrences')
  const tDispatch = useTranslations('QualityDispatch')
  const tSuppliers = useTranslations('QualitySuppliers')
  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.user?.role)
  const canManage = can(role, 'create', 'quality')
  // Custo com o fornecedor: permissão própria (hoje ADMIN e ASSISTANT, como a spec).
  const showCosts = can(role, 'read', 'qualityCost')

  const [tab, setTab] = useState('occurrences')
  const [creating, setCreating] = useState(false)
  // Remessa recém-criada: abre o painel dela assim que a aba Remessas listar a linha.
  const [openDispatchId, setOpenDispatchId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<{
    kind: 'cancel' | 'discard'
    occurrence: QualityOccurrenceDto
  } | null>(null)

  // As três listas vêm inteiras (sem paginação no servidor): busca, filtros e
  // abas por situação rodam no DataTable, no cliente.
  const occurrences = useQualityOccurrences({})
  const dispatches = useSupplierDispatches({})
  const summary = useSupplierQuality()
  const { data: suppliers } = useGetSuppliers()

  useEffect(() => {
    if (
      tab === 'dispatches' &&
      openDispatchId &&
      dispatches.data?.some((dispatch) => dispatch.id === openDispatchId)
    ) {
      window.dispatchEvent(
        new CustomEvent(OPEN_RECORD_EVENT, { detail: { id: openDispatchId } })
      )
      setOpenDispatchId(null)
    }
  }, [tab, openDispatchId, dispatches.data])

  const createDispatch = useCreateDispatch(queryClient)
  const cancelOccurrence = useCancelOccurrence(queryClient)
  const discardOccurrence = useDiscardOccurrence(queryClient)

  const runConfirmed = () => {
    if (!confirming) return
    const { kind, occurrence } = confirming
    if (kind === 'cancel') cancelOccurrence.mutate({ id: occurrence.id })
    else discardOccurrence.mutate({ id: occurrence.id })
    setConfirming(null)
  }

  /** Erro de carga no lugar da tabela; carregando/vazio ficam por conta do DataTable. */
  const list = (
    query: { isError: boolean; refetch: () => unknown },
    content: React.ReactNode
  ) =>
    query.isError ? (
      <div className="p-4">
        <ErrorState
          description={t('loadError')}
          onRetry={() => query.refetch()}
        />
      </div>
    ) : (
      content
    )

  return (
    <>
      <HeaderActions>
        {canManage && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus />
            <span className="hidden sm:inline">{t('newDispatch')}</span>
          </Button>
        )}
      </HeaderActions>

      <div className="flex min-h-0 flex-1 flex-col">
        <Tabs
          value={tab}
          onValueChange={setTab}
          className="min-h-0 flex-1 gap-0"
        >
          {/* Barra fixa: nunca rola; no celular ela mesma rola na horizontal. */}
          <div className="bg-background scrollbar-none flex shrink-0 items-center gap-3 overflow-x-auto overflow-y-hidden border-b px-3 py-2 [scrollbar-width:none] md:px-4 [&::-webkit-scrollbar]:hidden">
            <TabsList aria-label={t('title')} className="w-max shrink-0">
              <TabsTrigger value="occurrences" className="px-3">
                {t('tabs.occurrences')}
              </TabsTrigger>
              <TabsTrigger value="dispatches" className="px-3">
                {t('tabs.dispatches')}
              </TabsTrigger>
              <TabsTrigger value="suppliers" className="px-3">
                {t('tabs.suppliers')}
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="occurrences" className={PANE}>
            {list(
              occurrences,
              <OccurrencesTable
                occurrences={occurrences.data ?? EMPTY_OCCURRENCES}
                showCosts={showCosts}
                isLoading={occurrences.isLoading}
                emptyState={
                  <EmptyState
                    title={tOcc('empty')}
                    description={tOcc('emptyHint')}
                  />
                }
                onCancel={
                  canManage
                    ? (occurrence) =>
                        setConfirming({ kind: 'cancel', occurrence })
                    : undefined
                }
                onDiscard={
                  canManage
                    ? (occurrence) =>
                        setConfirming({ kind: 'discard', occurrence })
                    : undefined
                }
              />
            )}
          </TabsContent>

          <TabsContent value="dispatches" className={PANE}>
            {list(
              dispatches,
              <DispatchesTable
                dispatches={dispatches.data ?? EMPTY_DISPATCHES}
                showCosts={showCosts}
                isLoading={dispatches.isLoading}
                emptyState={
                  <EmptyState
                    title={tDispatch('empty')}
                    description={tDispatch('emptyHint')}
                  />
                }
              />
            )}
          </TabsContent>

          <TabsContent value="suppliers" className={PANE}>
            {list(
              summary,
              <SupplierSummary
                suppliers={summary.data ?? EMPTY_SUPPLIERS}
                showCosts={showCosts}
                isLoading={summary.isLoading}
                emptyState={
                  <EmptyState
                    title={tSuppliers('empty')}
                    description={tSuppliers('emptyHint')}
                  />
                }
              />
            )}
          </TabsContent>
        </Tabs>
      </div>

      <DispatchCreateDialog
        isOpen={creating}
        suppliers={(suppliers ?? []).map((s) => ({
          id: s.id,
          name: s.name.value
        }))}
        busy={createDispatch.isPending}
        onClose={() => setCreating(false)}
        onSubmit={async (dto) => {
          // Uma chamada só (remessa + peças, atômica no servidor). Se falhar, o
          // erro sobe e o diálogo continua aberto; o toast sai no hook.
          const created = await createDispatch.mutateAsync({ data: dto })
          const id = (created as { data?: { id?: string } }).data?.id
          setTab('dispatches')
          if (id) setOpenDispatchId(id)
        }}
      />

      <QualityConfirmDialog
        open={confirming !== null}
        title={confirming ? tOcc(`${confirming.kind}Title`) : ''}
        description={confirming ? tOcc(`${confirming.kind}Description`) : ''}
        backLabel={tOcc('back')}
        confirmLabel={tOcc('confirm')}
        destructive={confirming?.kind === 'discard'}
        onConfirm={runConfirmed}
        onCancel={() => setConfirming(null)}
      />
    </>
  )
}
