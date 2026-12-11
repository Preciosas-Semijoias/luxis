'use client'

import { useMemo, useState } from 'react'
import {
  Archive,
  CalendarClock,
  Copy,
  Megaphone,
  Pencil,
  TimerOff
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { CampaignDto } from '@/api/model'
import { CampaignStatusChip } from '@/components/campaigns/campaign-status-chip'
import {
  type DataTableAction,
  DataTable
} from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useCampaignPalettes, useCampaignsPage } from '@/hooks/use-campaigns'
import { useServerPage } from '@/hooks/use-server-page'
import {
  CAMPAIGN_FILTERS,
  type CampaignStatus,
  campaignStatusClass,
  displayStatus,
  toCampaignsPageParams
} from '@/lib/campaigns'
import { useFormatters } from '@/lib/use-formatters'

export type CampaignRow = CampaignDto & {
  /** Estado exibido (arquivada vence a janela). */
  state: CampaignStatus | 'ARCHIVED'
  /** "01/12/2026 – 26/12/2026", para busca/exportação. */
  window: string
  paletteLabel: string
  modeLabel: string
}

const INITIAL_PAGE = { page: 1, limit: 50 }
const helper = createDataTableColumnHelper<CampaignRow>()

type Props = {
  onEdit: (campaign: CampaignDto) => void
  onArchive: (id: string) => Promise<unknown>
  onDuplicate: (id: string) => Promise<unknown>
  /** Abre o diálogo da janela (efeito nas ofertas antes de gravar). */
  onChangeWindow: (campaign: CampaignDto) => void
  /** Mesmo diálogo, com o fim em agora (só campanha ativa). */
  onEndNow: (campaign: CampaignDto) => void
  emptyState?: React.ReactNode
}

/** Lista de campanhas (admin): estado em chip, janela, paleta e modo do cabeçalho. */
export function CampaignsTable({
  onEdit,
  onArchive,
  onDuplicate,
  onChangeWindow,
  onEndNow,
  emptyState
}: Props) {
  const t = useTranslations('Campaigns')
  const tStatuses = useTranslations('Campaigns.statuses')
  const tModes = useTranslations('Campaigns.modes')
  const f = useFormatters()
  const [archiving, setArchiving] = useState<CampaignDto | null>(null)

  const {
    items: campaigns,
    server,
    isLoading
  } = useServerPage({
    translate: toCampaignsPageParams,
    initial: INITIAL_PAGE,
    usePage: useCampaignsPage
  })
  const { data: palettes } = useCampaignPalettes()

  const rows = useMemo<CampaignRow[]>(
    () =>
      campaigns.map((campaign) => ({
        ...campaign,
        state: displayStatus(campaign),
        window: `${f.date(campaign.startsAt)} – ${f.date(campaign.endsAt)}`,
        paletteLabel:
          palettes?.find((p) => p.key === campaign.palette)?.label ??
          campaign.palette,
        modeLabel: tModes(campaign.headerMode)
      })),
    [campaigns, palettes, f, tModes]
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('name', {
          enableSorting: false,
          header: t('name'),
          size: 260,
          meta: { label: t('name') },
          cell: ({ getValue }) => (
            <span className="truncate font-medium">{getValue()}</span>
          )
        }),
        helper.accessor('state', {
          id: 'status',
          enableSorting: false,
          header: t('status'),
          size: 130,
          meta: {
            label: t('status'),
            format: (v) => tStatuses(v as CampaignStatus | 'ARCHIVED'),
            export: {
              value: (row: CampaignRow) => tStatuses(row.state)
            },
            filter: {
              variant: 'select',
              options: CAMPAIGN_FILTERS.map((status) => ({
                value: status,
                label: tStatuses(status),
                dotClassName: campaignStatusClass[status].split(' ')[0]
              }))
            }
          },
          cell: ({ getValue }) => <CampaignStatusChip status={getValue()} />
        }),
        helper.accessor('window', {
          enableSorting: false,
          header: t('window'),
          size: 230,
          meta: { label: t('window') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        }),
        helper.accessor('paletteLabel', {
          enableSorting: false,
          header: t('palette'),
          size: 150,
          meta: { label: t('palette') }
        }),
        helper.accessor('modeLabel', {
          enableSorting: false,
          header: t('mode'),
          size: 130,
          meta: { label: t('mode') }
        })
      ]),
    [t, tStatuses]
  )

  const rowActions = (row: CampaignRow): DataTableAction[] => [
    {
      id: 'edit',
      label: t('edit'),
      icon: Pencil,
      primary: true,
      onSelect: () => onEdit(row)
    },
    ...(row.archived
      ? []
      : [
          {
            id: 'window',
            label: t('windowDialog.change'),
            icon: CalendarClock,
            onSelect: () => onChangeWindow(row)
          }
        ]),
    ...(!row.archived && row.status === 'ACTIVE'
      ? [
          {
            id: 'end-now',
            label: t('windowDialog.endEarly'),
            icon: TimerOff,
            onSelect: () => onEndNow(row)
          }
        ]
      : []),
    {
      id: 'duplicate',
      label: t('duplicate'),
      icon: Copy,
      onSelect: () => void onDuplicate(row.id)
    },
    ...(row.archived
      ? []
      : [
          {
            id: 'archive',
            label: t('archive'),
            icon: Archive,
            destructive: true,
            separator: true,
            onSelect: () => setArchiving(row)
          }
        ])
  ]

  return (
    <>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(row) => row.id}
        storageKey="admin-campaigns"
        exportFileName={t('exportFileName')}
        isLoading={isLoading}
        server={server}
        searchPlaceholder={t('search')}
        rowActions={rowActions}
        emptyState={
          emptyState ?? (
            <div className="text-muted-foreground flex flex-col items-center gap-2 p-8 text-center text-sm">
              <Megaphone className="size-6" />
              {t('empty')}
            </div>
          )
        }
        renderMobileItem={(row) => (
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{row.name}</div>
              <div className="text-muted-foreground truncate text-xs tabular">
                {row.window}
              </div>
              <div className="text-muted-foreground truncate text-xs">
                {row.paletteLabel} · {row.modeLabel}
              </div>
            </div>
            <CampaignStatusChip status={row.state} />
          </div>
        )}
      />

      <AlertDialog
        open={archiving !== null}
        onOpenChange={(open) => !open && setArchiving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('archiveConfirm.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('archiveConfirm.description', { name: archiving?.name ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="secondary"
              className="min-h-11"
              onClick={() => setArchiving(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              className="min-h-11"
              onClick={async () => {
                const target = archiving
                setArchiving(null)
                if (target) await onArchive(target.id)
              }}
            >
              {t('archiveConfirm.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
