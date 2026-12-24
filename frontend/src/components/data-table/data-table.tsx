'use client'

import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  type ColumnFiltersState,
  type ColumnOrderState,
  type ColumnPinningState,
  type ColumnSizingState,
  type ColumnVisibilityState,
  type GroupingState,
  type PaginationState,
  type RowData,
  type SortingState,
  useTable
} from '@tanstack/react-table'
import { AnimatePresence, motion } from 'motion/react'
import { useScrollNudge } from '@/hooks/use-scroll-nudge'
import {
  ChevronRight,
  ClipboardCopy,
  Ellipsis,
  FileSpreadsheet,
  Pin,
  SearchX,
  X
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/use-mobile'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle
} from '@/components/ui/drawer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import {
  type DataTableColumn,
  type DataTableColumnDef,
  type DataTableHeader,
  type DataTableInstance,
  type DataTableRow,
  dataTableFeatures
} from '@/components/data-table/features'
import {
  DataTableColumnHeader,
  headerAriaSort,
  moveColumn
} from '@/components/data-table/data-table-column-header'
import {
  type ContextTarget,
  type DataTableAction,
  DataTableContextMenu
} from '@/components/data-table/data-table-context-menu'
import {
  cellRangesToTsv,
  exportRowsToXlsx,
  leafRows,
  rowsToTsv
} from '@/components/data-table/data-table-export'
import { DataTablePagination } from '@/components/data-table/data-table-pagination'
import {
  type DataTableDensity,
  type DataTableLayout,
  DataTableToolbar
} from '@/components/data-table/data-table-toolbar'
import { usePersistedState } from '@/components/data-table/use-persisted-state'
import { OPEN_RECORD_EVENT } from '@/components/layout/command-menu'

export type { DataTableAction } from '@/components/data-table/data-table-context-menu'

export type DataTableView<TData> = {
  id: string
  label: string
  filter?: (row: TData) => boolean
}

export type DetailContext = {
  close: () => void
  next?: () => void
  previous?: () => void
}

/** Consulta enviada ao servidor quando a tabela está em modo `server`. */
export type DataTableServerQuery = {
  pageIndex: number
  pageSize: number
  sorting: SortingState
  columnFilters: ColumnFiltersState
  globalFilter: string
  viewId?: string
}

/**
 * Modo servidor: a página, a busca, os filtros, a ordenação e as abas vêm do
 * banco. `data` passa a ser só a página atual.
 */
export type DataTableServer = {
  /** Total de registros que atendem aos filtros (todas as páginas). */
  total: number
  /** Há uma consulta em andamento (a página anterior segue visível). */
  fetching?: boolean
  onQueryChange: (query: DataTableServerQuery) => void
  /** Contagem por aba (id da aba → quantidade). */
  viewCounts?: Record<string, number>
  /** Somas do conjunto filtrado, por id de coluna (colunas `footerSum`). */
  totals?: Record<string, number>
}

export type DataTableProps<TData extends RowData> = {
  data: TData[]
  columns: DataTableColumnDef<TData>[]
  getRowId: (row: TData) => string
  /** Chave para lembrar colunas, larguras, densidade etc. no navegador. */
  storageKey?: string
  isLoading?: boolean
  searchPlaceholder?: string
  /** Esconde a busca (consultas que o servidor não faz por texto). */
  hideSearch?: boolean
  /** Nome base do .xlsx exportado. */
  exportFileName: string
  initialSorting?: SortingState
  initialColumnVisibility?: ColumnVisibilityState
  initialColumnPinning?: ColumnPinningState
  enableRowSelection?: boolean
  rowActions?: (row: TData) => DataTableAction[]
  bulkActions?: (rows: TData[]) => DataTableAction[]
  renderDetail?: (row: TData, context: DetailContext) => ReactNode
  /** Rótulo acessível do painel de detalhes. */
  detailLabel?: (row: TData) => string
  /** Item da lista no mobile (e card no modo grade). */
  renderMobileItem?: (row: TData) => ReactNode
  renderCard?: (row: TData) => ReactNode
  /** Cartão grande com imagem (modo galeria; no celular, padrão da lista). */
  renderGallery?: (row: TData) => ReactNode
  views?: DataTableView<TData>[]
  toolbarEnd?: ReactNode
  emptyState?: ReactNode
  getRowClassName?: (row: TData) => string | undefined
  /** Modo servidor (paginação, busca, filtros e ordenação no banco). */
  server?: DataTableServer
}

type Prefs = {
  columnVisibility: ColumnVisibilityState
  columnOrder: ColumnOrderState
  columnSizing: ColumnSizingState
  columnPinning: ColumnPinningState
  pageSize: number
  density: DataTableDensity
  layout: DataTableLayout
  /** Lista de cards no celular: lista compacta ou galeria de imagens. */
  mobileLayout: 'list' | 'gallery'
}

/** Galeria: 2 colunas no celular, cartões largos no desktop. */
const GALLERY_GRID =
  'grid grid-cols-2 gap-3 p-3 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-4 md:p-4'

const NO_ROW_CLICK =
  'button, a, input, textarea, select, label, [role="checkbox"], [role="menuitem"], [data-no-row-click]'

function pinnedStyle<TData extends RowData>(
  column: DataTableColumn<TData>
): CSSProperties {
  const pinned = column.getIsPinned()
  if (!pinned) return {}
  return {
    position: 'sticky',
    insetInlineStart: pinned === 'start' ? column.getStart('start') : undefined,
    insetInlineEnd: pinned === 'end' ? column.getAfter('end') : undefined,
    zIndex: 1
  }
}

function selectionShadow(
  edges: {
    top: boolean
    right: boolean
    bottom: boolean
    left: boolean
  },
  isRange: boolean
) {
  const c = isRange
    ? 'var(--primary)'
    : 'color-mix(in oklch, var(--primary) 55%, transparent)'
  const w = isRange ? 2 : 1
  const parts = [
    edges.top && `inset 0 ${w}px 0 0 ${c}`,
    edges.bottom && `inset 0 -${w}px 0 0 ${c}`,
    edges.left && `inset ${w}px 0 0 0 ${c}`,
    edges.right && `inset -${w}px 0 0 0 ${c}`
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : undefined
}

/** Digitando ou dentro de uma camada (janela, menu) que não seja `ownLayer`. */
function isTypingTarget(
  target: EventTarget | null,
  ownLayer?: HTMLElement | null
) {
  const el = target as HTMLElement | null
  return (
    !!el &&
    (el.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ||
      (el.closest('[role="dialog"], [role="menu"], [role="listbox"]') ??
        ownLayer ??
        null) !== (ownLayer ?? null))
  )
}

/**
 * Tabela "viva" baseada no TanStack Table v9: busca fuzzy, filtros por
 * facetas, ordenação múltipla, colunas redimensionáveis/reordenáveis/fixáveis,
 * agrupamento com totais, seleção de linhas e de células, menu de contexto,
 * exportação .xlsx e painel de detalhes à direita (gaveta no mobile).
 *
 * Ocupa toda a altura do pai: só o corpo da tabela rola.
 */
export function DataTable<TData extends RowData>({
  data,
  columns: columnsProp,
  getRowId,
  storageKey,
  isLoading,
  searchPlaceholder,
  hideSearch,
  exportFileName,
  initialSorting,
  initialColumnVisibility,
  initialColumnPinning,
  enableRowSelection = true,
  rowActions,
  bulkActions,
  renderDetail,
  detailLabel,
  renderMobileItem,
  renderCard,
  renderGallery,
  views,
  toolbarEnd,
  emptyState,
  getRowClassName,
  server
}: DataTableProps<TData>) {
  const t = useTranslations('DataTable')
  const isMobile = useIsMobile()
  const searchRef = useRef<HTMLInputElement>(null)
  const rowActionsRef = useRef(rowActions)
  rowActionsRef.current = rowActions
  const hasRowActions = !!rowActions
  const scrollRef = useRef<HTMLDivElement>(null)

  const defaultPrefs = useMemo<Prefs>(
    () => ({
      columnVisibility: initialColumnVisibility ?? {},
      columnOrder: [],
      columnSizing: {},
      columnPinning: initialColumnPinning ?? {
        start: enableRowSelection ? ['select'] : [],
        end: hasRowActions ? ['actions'] : []
      },
      pageSize: 50,
      density: 'compact',
      layout: 'table',
      mobileLayout: 'gallery'
    }),
    [
      initialColumnVisibility,
      initialColumnPinning,
      enableRowSelection,
      hasRowActions
    ]
  )
  const [prefs, setPrefs, resetPrefs] = usePersistedState<Prefs>(
    storageKey ? `preciosas:table:${storageKey}:v1` : undefined,
    defaultPrefs
  )
  const setPref = useCallback(
    <K extends keyof Prefs>(key: K) =>
      (updater: Prefs[K] | ((old: Prefs[K]) => Prefs[K])) =>
        setPrefs((old) => ({
          ...old,
          [key]:
            typeof updater === 'function'
              ? (updater as (old: Prefs[K]) => Prefs[K])(old[key])
              : updater
        })),
    [setPrefs]
  )

  const [sorting, setSorting] = useState<SortingState>(initialSorting ?? [])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [globalFilter, setGlobalFilter] = useState<string>(() =>
    typeof window === 'undefined'
      ? ''
      : (new URLSearchParams(window.location.search).get('q') ?? '')
  )
  const [grouping, setGrouping] = useState<GroupingState>([])
  const [pageIndex, setPageIndex] = useState(0)
  const [viewId, setViewId] = useState(views?.[0]?.id)
  const viewsRef = useRef<HTMLDivElement>(null)
  useScrollNudge(viewsRef, 'table-views', [views?.length])
  const detailRef = useRef<HTMLDivElement>(null)
  const [detailId, setDetailId] = useState<string | null>(() =>
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get('id')
  )
  const [contextTarget, setContextTarget] = useState<ContextTarget>({})
  const [dragColumn, setDragColumn] = useState<string | null>(null)
  const [dropColumn, setDropColumn] = useState<string | null>(null)

  const viewData = useMemo(() => {
    if (server) return data
    const view = views?.find((v) => v.id === viewId)
    return view?.filter ? data.filter(view.filter) : data
  }, [data, views, viewId, server])

  const viewCounts = useMemo(
    () =>
      server?.viewCounts ??
      Object.fromEntries(
        (views ?? []).map((view) => [
          view.id,
          view.filter ? data.filter(view.filter).length : data.length
        ])
      ),
    [data, views, server?.viewCounts]
  )

  const columns = useMemo<DataTableColumnDef<TData>[]>(() => {
    const normalized = columnsProp.map((column) => {
      const meta = column.meta
      const variant = meta?.filter?.variant
      return {
        ...column,
        filterFn:
          column.filterFn ??
          (variant === 'select'
            ? 'inSet'
            : variant === 'range'
              ? 'inNumberRange'
              : variant === 'date'
                ? 'dateRange'
                : undefined),
        enableGrouping: column.enableGrouping ?? variant === 'select',
        aggregationFn:
          column.aggregationFn ?? (meta?.footerSum ? 'sum' : undefined),
        aggregatedCell:
          column.aggregatedCell ??
          (meta?.footerSum
            ? ({ getValue }: { getValue: () => unknown }) => (
                <span className="text-muted-foreground font-medium tabular">
                  {meta.format ? meta.format(getValue()) : String(getValue())}
                </span>
              )
            : undefined)
      } as DataTableColumnDef<TData>
    })

    const extra: DataTableColumnDef<TData>[] = []
    if (enableRowSelection) {
      extra.push({
        id: 'select',
        size: 40,
        minSize: 40,
        maxSize: 40,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        enableGrouping: false,
        enablePinning: false,
        enableGlobalFilter: false,
        enableCellSelection: false,
        meta: { export: false, align: 'center' },
        header: ({ table }) => (
          <Checkbox
            aria-label={t('selectAll')}
            checked={
              table.getIsAllPageRowsSelected() ||
              (table.getIsSomePageRowsSelected() && 'indeterminate')
            }
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
          />
        ),
        cell: ({ row }) =>
          row.getIsGrouped() ? null : (
            <Checkbox
              aria-label={t('selectRow')}
              checked={row.getIsSelected()}
              disabled={!row.getCanSelect()}
              onClick={row.getToggleSelectedHandler()}
            />
          )
      })
    }
    const tail: DataTableColumnDef<TData>[] = []
    if (hasRowActions) {
      tail.push({
        id: 'actions',
        size: 48,
        minSize: 48,
        maxSize: 48,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        enableGrouping: false,
        enablePinning: false,
        enableGlobalFilter: false,
        enableCellSelection: false,
        meta: { export: false, align: 'end' },
        header: () => <span className="sr-only">{t('actions')}</span>,
        cell: ({ row }) =>
          row.getIsGrouped() ? null : (
            <RowActionsMenu
              actions={rowActionsRef.current?.(row.original) ?? []}
            />
          )
      })
    }
    return [...extra, ...normalized, ...tail]
  }, [columnsProp, enableRowSelection, hasRowActions, t])

  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: viewData,
    getRowId: (row) => getRowId(row),
    state: {
      sorting,
      columnFilters,
      globalFilter,
      grouping,
      columnVisibility: prefs.columnVisibility,
      columnOrder: prefs.columnOrder,
      columnSizing: prefs.columnSizing,
      columnPinning: prefs.columnPinning,
      pagination: { pageIndex, pageSize: prefs.pageSize }
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    onGroupingChange: setGrouping,
    onColumnVisibilityChange: setPref('columnVisibility'),
    onColumnOrderChange: setPref('columnOrder'),
    onColumnSizingChange: setPref('columnSizing'),
    onColumnPinningChange: setPref('columnPinning'),
    onPaginationChange: (updater) => {
      const current: PaginationState = { pageIndex, pageSize: prefs.pageSize }
      const next = typeof updater === 'function' ? updater(current) : updater
      setPageIndex(next.pageIndex)
      if (next.pageSize !== prefs.pageSize) setPref('pageSize')(next.pageSize)
    },
    globalFilterFn: 'fuzzy',
    ...(server
      ? {
          manualPagination: true,
          manualSorting: true,
          manualFiltering: true,
          rowCount: server.total
        }
      : {}),
    columnResizeMode: 'onChange',
    enableRowSelection,
    enableMultiSort: true,
    autoResetPageIndex: true,
    keepPinnedRows: true,
    autoResetExpanded: false,
    defaultColumn: { size: 160, minSize: 64, maxSize: 640 }
  }) as DataTableInstance<TData>

  // O índice da página volta ao início quando filtros/busca mudam.
  useEffect(() => setPageIndex(0), [columnFilters, globalFilter, viewId])

  // Modo servidor: toda mudança de página/busca/filtro/ordem/aba vira consulta.
  const onQueryChange = server?.onQueryChange
  const pageSize = prefs.pageSize
  useEffect(() => {
    onQueryChange?.({
      pageIndex,
      pageSize,
      sorting,
      columnFilters,
      globalFilter,
      viewId
    })
  }, [
    onQueryChange,
    pageIndex,
    pageSize,
    sorting,
    columnFilters,
    globalFilter,
    viewId
  ])

  const detailRow = useMemo(
    () =>
      detailId ? data.find((row) => getRowId(row) === detailId) : undefined,
    [data, detailId, getRowId]
  )

  useEffect(() => {
    const handler = (event: Event) => {
      const id = (event as CustomEvent<{ id: string }>).detail?.id
      if (id) openDetail(id)
    }
    window.addEventListener(OPEN_RECORD_EVENT, handler)
    return () => window.removeEventListener(OPEN_RECORD_EVENT, handler)
  })

  const navRows = leafRows(table.getPrePaginatedRowModel().rows)
  const detailIndex = navRows.findIndex((row) => row.id === detailId)

  const openDetail = useCallback(
    (id: string | null) => {
      if (!renderDetail) return
      setDetailId(id)
      const url = new URL(window.location.href)
      if (id) url.searchParams.set('id', id)
      else url.searchParams.delete('id')
      window.history.replaceState(window.history.state, '', url)
    },
    [renderDetail]
  )

  const gotoDetail = (delta: 1 | -1) => {
    const target = navRows[detailIndex + delta]
    if (!target) return
    openDetail(target.id)
    const pageSize = prefs.pageSize
    const targetPage = Math.floor((detailIndex + delta) / pageSize)
    if (!grouping.length && targetPage !== pageIndex) setPageIndex(targetPage)
    requestAnimationFrame(() =>
      scrollRef.current
        ?.querySelector(`[data-row-id="${CSS.escape(target.id)}"]`)
        ?.scrollIntoView({ block: 'nearest' })
    )
  }

  const detailContext: DetailContext = {
    close: () => openDetail(null),
    next:
      detailIndex >= 0 && detailIndex < navRows.length - 1
        ? () => gotoDetail(1)
        : undefined,
    previous: detailIndex > 0 ? () => gotoDetail(-1) : undefined
  }

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        toast.success(t('copied'))
      } catch {
        toast.error(t('copyError'))
      }
    },
    [t]
  )

  const exportRows = useCallback(
    async (rows: DataTableRow<TData>[]) => {
      const id = toast.loading(t('exporting'))
      try {
        await exportRowsToXlsx(table, rows, exportFileName)
        toast.success(t('exportSuccess', { count: leafRows(rows).length }), {
          id
        })
      } catch (error) {
        console.error(error)
        toast.error(t('exportError'), { id })
      }
    },
    [table, exportFileName, t]
  )

  const exportScope = (scope: 'all' | 'selection' | 'page') =>
    exportRows(
      scope === 'selection'
        ? table.getSelectedRowModel().rows
        : scope === 'page'
          ? table.getRowModel().rows
          : table.getPrePaginatedRowModel().rows
    )

  const copyCells = () =>
    copy(cellRangesToTsv(table.getSelectedCellRangesData()))

  // Atalhos globais da página: "/" foca a busca; J/K navegam no detalhe.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const panel = detailRef.current
      if (isTypingTarget(event.target, panel)) return
      if (event.metaKey || event.ctrlKey) return
      const inDetail = !!panel?.contains(event.target as Node)
      const onPage = event.target === document.body || event.target === panel
      if (event.key === '/' && !inDetail) {
        event.preventDefault()
        searchRef.current?.focus()
      } else if (
        detailId &&
        ((event.key === 'j' && (onPage || inDetail)) ||
          (event.key === 'ArrowDown' && onPage))
      ) {
        event.preventDefault()
        detailContext.next?.()
      } else if (
        detailId &&
        ((event.key === 'k' && (onPage || inDetail)) ||
          (event.key === 'ArrowUp' && onPage))
      ) {
        event.preventDefault()
        detailContext.previous?.()
      } else if (event.key === 'Escape' && detailId) {
        openDetail(null)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const onGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (isTypingTarget(event.target)) return
    const mod = event.metaKey || event.ctrlKey
    const focused = table.getFocusedCell()
    if (mod && event.key.toLowerCase() === 'c') {
      if (table.getSelectedCellCount() > 1) copyCells()
      else if (table.getSelectedRowModel().rows.length > 0)
        copy(rowsToTsv(table, table.getSelectedRowModel().rows))
      else if (focused) copy(String(focused.getValue() ?? ''))
      event.preventDefault()
    } else if (mod && event.key.toLowerCase() === 'a') {
      table.toggleAllRowsSelected(true)
      event.preventDefault()
    } else if (event.key.startsWith('Arrow') && focused) {
      const direction = event.key.slice(5).toLowerCase() as
        | 'up'
        | 'down'
        | 'left'
        | 'right'
      if (event.shiftKey) table.extendCellSelection(direction)
      else table.moveCellSelection(direction)
      event.preventDefault()
      requestAnimationFrame(() =>
        scrollRef.current
          ?.querySelector('[data-focused="true"]')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      )
    } else if (event.key === 'Enter' && focused) {
      openDetail(focused.row.id)
    } else if (event.key === ' ' && focused) {
      focused.row.toggleSelected()
      event.preventDefault()
    } else if (event.key === 'Escape') {
      table.resetCellSelection(true)
    }
  }

  const onContextMenuCapture = (event: React.MouseEvent) => {
    const el = event.target as HTMLElement
    const rowEl = el.closest<HTMLElement>('[data-row-id]')
    const cellEl = el.closest<HTMLElement>('[data-column-id]')
    setContextTarget({
      rowId: rowEl?.dataset.rowId,
      columnId: cellEl?.dataset.columnId
    })
  }

  const onRowClick = (event: React.MouseEvent, row: DataTableRow<TData>) => {
    if ((event.target as HTMLElement).closest(NO_ROW_CLICK)) return
    if (row.getIsGrouped()) {
      row.toggleExpanded()
      return
    }
    if (table.getSelectedCellCount() > 1) return
    if (event.shiftKey || event.metaKey || event.ctrlKey) return
    openDetail(row.id)
  }

  const visibleColumns = table.getVisibleLeafColumns()
  const startHeaders = table.getStartLeafHeaders()
  const centerHeaders = table.getCenterLeafHeaders()
  const endHeaders = table.getEndLeafHeaders()
  const orderedHeaders = [...startHeaders, ...centerHeaders, ...endHeaders]
  // Coluna "elástica" entre o centro e as fixadas à direita: absorve a sobra
  // de largura sem deslocar os offsets das colunas fixadas.
  const fillerIndex = startHeaders.length + centerHeaders.length
  const withFiller = <T,>(items: T[], filler: T) => [
    ...items.slice(0, fillerIndex),
    filler,
    ...items.slice(fillerIndex)
  ]
  const hasFooter = visibleColumns.some((c) => c.columnDef.meta?.footerSum)
  const rowHeight = prefs.density === 'compact' ? 'h-10' : 'h-14'
  const selectedRows = table.getSelectedRowModel().rows
  const footerRows = leafRows(
    selectedRows.length > 0 ? selectedRows : table.getFilteredRowModel().rows
  )

  const filteredCount = server
    ? server.total
    : table.getFilteredRowModel().rows.length
  const showEmpty = !isLoading && data.length === 0 && emptyState
  const cardRenderer = renderCard ?? renderMobileItem
  const galleryAvailable = !!renderGallery
  const showGallery = isMobile
    ? galleryAvailable && prefs.mobileLayout !== 'list'
    : galleryAvailable && prefs.layout === 'gallery'
  const layout: DataTableLayout = isMobile
    ? showGallery
      ? 'gallery'
      : 'table'
    : prefs.layout === 'gallery'
      ? galleryAvailable
        ? 'gallery'
        : 'table'
      : cardRenderer
        ? prefs.layout
        : 'table'

  const renderHeaderCell = (header: DataTableHeader<TData>) => {
    const column = header.column
    const pinned = column.getIsPinned()
    const isUtility = column.id === 'select' || column.id === 'actions'
    const canDrag = !pinned && !isUtility
    return (
      <th
        key={header.id}
        data-column-id={column.id}
        colSpan={header.colSpan}
        aria-sort={headerAriaSort(column)}
        style={pinnedStyle(column)}
        onDragOver={
          dragColumn && canDrag
            ? (e) => {
                e.preventDefault()
                setDropColumn(column.id)
              }
            : undefined
        }
        onDrop={
          dragColumn && canDrag
            ? (e) => {
                e.preventDefault()
                moveColumn(table, dragColumn, column.id)
                setDragColumn(null)
                setDropColumn(null)
              }
            : undefined
        }
        className={cn(
          'group/th text-muted-foreground relative h-9 border-b px-3 text-left align-middle text-xs font-medium whitespace-nowrap select-none',
          'bg-surface',
          pinned === 'start' && 'shadow-[inset_-1px_0_0_var(--border)]',
          pinned === 'end' && 'shadow-[inset_1px_0_0_var(--border)]',
          isUtility && 'px-2',
          dropColumn === column.id &&
            dragColumn !== column.id &&
            'bg-primary/10',
          column.columnDef.meta?.headerClassName
        )}
      >
        {header.isPlaceholder ? null : isUtility ? (
          <div
            className={cn(
              'flex items-center',
              column.id === 'select' ? 'justify-center' : 'justify-end'
            )}
          >
            <table.FlexRender header={header} />
          </div>
        ) : (
          <div
            draggable={canDrag}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              setDragColumn(column.id)
            }}
            onDragEnd={() => {
              setDragColumn(null)
              setDropColumn(null)
            }}
            className={cn(canDrag && 'cursor-grab active:cursor-grabbing')}
          >
            {typeof column.columnDef.header === 'string' ||
            !column.columnDef.header ? (
              <DataTableColumnHeader header={header} table={table} />
            ) : (
              <table.FlexRender header={header} />
            )}
          </div>
        )}
        {column.getCanResize() && (
          <div
            role="separator"
            aria-orientation="vertical"
            onMouseDown={header.getResizeHandler()}
            onTouchStart={header.getResizeHandler()}
            onDoubleClick={() => column.resetSize()}
            className={cn(
              'absolute top-0 right-0 z-10 h-full w-1.5 cursor-col-resize touch-none',
              'after:bg-border after:absolute after:top-2 after:right-0 after:bottom-2 after:w-px',
              'hover:after:bg-primary opacity-0 group-hover/th:opacity-100',
              column.getIsResizing() && 'after:bg-primary opacity-100'
            )}
          />
        )}
      </th>
    )
  }

  const isRangeSelection = table.getSelectedCellCount() > 1

  const renderRow = (row: DataTableRow<TData>, region?: 'top' | 'bottom') => {
    const isGroup = row.getIsGrouped()
    const isActive = detailId === row.id
    const cells = [
      ...row.getStartVisibleCells(),
      ...row.getCenterVisibleCells(),
      ...row.getEndVisibleCells()
    ]
    return (
      <tr
        key={`${region ?? 'c'}-${row.id}`}
        data-row-id={row.id}
        data-state={row.getIsSelected() ? 'selected' : undefined}
        aria-selected={row.getIsSelected()}
        onClick={(e) => onRowClick(e, row)}
        className={cn(
          'group/row border-b transition-colors',
          rowHeight,
          renderDetail || isGroup ? 'cursor-pointer' : '',
          isGroup ? 'bg-muted/40 font-medium' : 'hover:bg-muted/40',
          row.getIsSelected() && 'bg-primary/[0.06] hover:bg-primary/10',
          isActive && 'bg-row-active hover:bg-row-active',
          region && 'bg-surface',
          !isGroup && getRowClassName?.(row.original)
        )}
      >
        {withFiller<ReactNode>(
          cells.map((cell, index) => {
            const column = cell.column
            const pinned = column.getIsPinned()
            const align = column.columnDef.meta?.align
            const canSelect = cell.getCanSelect()
            const isSelected = canSelect && cell.getIsSelected()
            const isFocused = canSelect && cell.getIsFocused()
            return (
              <td
                key={cell.id}
                data-column-id={column.id}
                data-focused={isFocused || undefined}
                onMouseDown={
                  canSelect ? cell.getSelectionStartHandler() : undefined
                }
                onMouseEnter={
                  canSelect ? cell.getSelectionExtendHandler() : undefined
                }
                style={{
                  ...pinnedStyle(column),
                  boxShadow: isSelected
                    ? selectionShadow(
                        cell.getSelectionEdges(),
                        isRangeSelection
                      )
                    : undefined
                }}
                className={cn(
                  'truncate px-3 align-middle text-sm',
                  column.id === 'select' && 'px-2 text-center',
                  column.id === 'actions' && 'px-1 text-right',
                  align === 'end' && 'text-right tabular',
                  align === 'center' && 'text-center',
                  pinned &&
                    'bg-background group-hover/row:bg-[color-mix(in_oklch,var(--muted)_40%,var(--background))]',
                  pinned &&
                    row.getIsSelected() &&
                    'bg-[color-mix(in_oklch,var(--primary)_6%,var(--background))]',
                  pinned &&
                    isActive &&
                    'bg-[color-mix(in_oklch,var(--primary)_9%,var(--background))]',
                  pinned === 'start' && 'shadow-[inset_-1px_0_0_var(--border)]',
                  pinned === 'end' && 'shadow-[inset_1px_0_0_var(--border)]',
                  isSelected && isRangeSelection && 'bg-primary/[0.08]',
                  isActive &&
                    index === 0 &&
                    'shadow-[inset_3px_0_0_var(--primary)]',
                  column.columnDef.meta?.cellClassName
                )}
              >
                {cell.getIsGrouped() ? (
                  <span className="flex items-center gap-1.5">
                    <ChevronRight
                      className={cn(
                        'size-4 shrink-0 transition-transform',
                        row.getIsExpanded() && 'rotate-90'
                      )}
                    />
                    <span className="truncate">
                      <table.FlexRender cell={cell} />
                    </span>
                    <span className="text-muted-foreground rounded-full border px-1.5 text-[10px] tabular">
                      {row.subRows.length}
                    </span>
                  </span>
                ) : (
                  <>
                    {region && index === 0 && column.id !== 'select' && (
                      <Pin className="text-primary mr-1 inline size-3" />
                    )}
                    <table.FlexRender cell={cell} />
                  </>
                )}
              </td>
            )
          }),
          <td key="filler" aria-hidden className="p-0" />
        )}
      </tr>
    )
  }

  const renderBody = () => {
    if (isLoading) {
      return Array.from({ length: 12 }).map((_, i) => (
        <tr key={`sk-${i}`} className={cn('border-b', rowHeight)}>
          {withFiller<ReactNode>(
            orderedHeaders.map((header) => (
              <td key={header.id} className="px-3">
                <Skeleton
                  className={cn(
                    'h-4',
                    header.column.id === 'select' ||
                      header.column.id === 'actions'
                      ? 'mx-auto w-4'
                      : i % 3 === 0
                        ? 'w-3/4'
                        : 'w-1/2'
                  )}
                />
              </td>
            )),
            <td key="filler" aria-hidden />
          )}
        </tr>
      ))
    }
    const top = table.getTopRows()
    const center = table.getCenterRows()
    const bottom = table.getBottomRows()
    if (top.length + center.length + bottom.length === 0) {
      return (
        <tr>
          <td colSpan={orderedHeaders.length + 1} className="h-64">
            <NoResults
              onClear={() => {
                table.resetColumnFilters(true)
                table.setGlobalFilter('')
              }}
            />
          </td>
        </tr>
      )
    }
    return (
      <>
        {top.map((row) => renderRow(row, 'top'))}
        {center.map((row) => renderRow(row))}
        {bottom.map((row) => renderRow(row, 'bottom'))}
      </>
    )
  }

  const renderFooter = () => {
    if (!hasFooter || isLoading) return null
    return (
      <tfoot className="bg-surface sticky bottom-0 z-10 shadow-[0_-1px_0_var(--border)]">
        <tr className="h-10">
          {withFiller<ReactNode>(
            orderedHeaders.map((header, index) => {
              const column = header.column
              const meta = column.columnDef.meta
              const serverSum =
                server?.totals && selectedRows.length === 0
                  ? server.totals[column.id]
                  : undefined
              const sum =
                serverSum !== undefined
                  ? serverSum
                  : meta?.footerSum
                    ? footerRows.reduce(
                        (acc, row) =>
                          acc + (Number(row.getValue(column.id)) || 0),
                        0
                      )
                    : undefined
              return (
                <td
                  key={header.id}
                  style={pinnedStyle(column)}
                  className={cn(
                    'bg-surface px-3 text-xs font-semibold whitespace-nowrap',
                    meta?.align === 'end' && 'text-right tabular'
                  )}
                >
                  {sum !== undefined ? (
                    meta?.format ? (
                      meta.format(sum)
                    ) : (
                      sum
                    )
                  ) : index === (enableRowSelection ? 1 : 0) ? (
                    <span className="text-muted-foreground font-medium">
                      {selectedRows.length > 0
                        ? t('totalSelection')
                        : t('total')}
                    </span>
                  ) : null}
                </td>
              )
            }),
            <td key="filler" aria-hidden className="bg-surface" />
          )}
        </tr>
      </tfoot>
    )
  }

  const renderTable = () => (
    <table
      className="w-full table-fixed border-separate border-spacing-0 text-sm"
      style={{ minWidth: table.getTotalSize() }}
    >
      <colgroup>
        {withFiller<ReactNode>(
          orderedHeaders.map((header) => (
            <col key={header.id} style={{ width: header.getSize() }} />
          )),
          <col key="filler" />
        )}
      </colgroup>
      <thead className="sticky top-0 z-20">
        <tr>
          {withFiller<ReactNode>(
            orderedHeaders.map(renderHeaderCell),
            <th key="filler" aria-hidden className="bg-surface border-b" />
          )}
        </tr>
      </thead>
      <tbody className="[&_td]:border-b-0 [&_tr]:border-border/70">
        {renderBody()}
      </tbody>
      {renderFooter()}
    </table>
  )

  const renderCards = (mode: 'list' | 'grid' | 'gallery') => {
    const asList = mode === 'list'
    const gallery = mode === 'gallery'
    const rows = leafRows(table.getRowModel().rows)
    if (isLoading) {
      return (
        <div
          className={cn(
            'gap-2 p-3',
            asList
              ? 'flex flex-col'
              : gallery
                ? GALLERY_GRID
                : 'grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] p-4'
          )}
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton
              key={i}
              className={cn('rounded-xl', gallery ? 'aspect-[4/5]' : 'h-24')}
            />
          ))}
        </div>
      )
    }
    if (rows.length === 0)
      return (
        <NoResults
          onClear={() => {
            table.resetColumnFilters(true)
            table.setGlobalFilter('')
          }}
        />
      )
    return (
      <div
        className={cn(
          asList
            ? 'flex flex-col gap-2 p-3'
            : gallery
              ? GALLERY_GRID
              : 'grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3 p-4'
        )}
      >
        {rows.map((row) => (
          <div
            key={row.id}
            data-row-id={row.id}
            role="button"
            tabIndex={0}
            onClick={(e) => onRowClick(e, row)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') openDetail(row.id)
            }}
            className={cn(
              'bg-card hover:border-primary/40 relative rounded-xl border text-left shadow-xs transition-all active:scale-[0.99]',
              gallery ? 'overflow-hidden p-0' : 'p-3',
              row.getIsSelected() && 'border-primary/50 bg-primary/[0.04]',
              detailId === row.id && 'border-primary ring-primary/20 ring-2'
            )}
          >
            {gallery
              ? renderGallery?.(row.original)
              : cardRenderer?.(row.original)}
          </div>
        ))}
      </div>
    )
  }

  const detailContent =
    detailRow && renderDetail ? renderDetail(detailRow, detailContext) : null
  const detailTitle = detailRow
    ? (detailLabel?.(detailRow) ?? t('details'))
    : ''

  return (
    <div className="flex h-full min-h-0 flex-col">
      {views && views.length > 1 && (
        <div
          ref={viewsRef}
          className="scrollbar-thin flex h-12 shrink-0 items-end gap-1 overflow-x-auto border-b px-3 md:px-4 md:h-10"
        >
          {views.map((view) => (
            <button
              key={view.id}
              type="button"
              onClick={() => setViewId(view.id)}
              className={cn(
                'relative flex h-full shrink-0 items-center gap-2 px-2.5 text-sm font-medium transition-colors',
                viewId === view.id
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {view.label}
              {viewCounts[view.id] !== undefined && (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-[10px] tabular',
                    viewId === view.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted'
                  )}
                >
                  {viewCounts[view.id]}
                </span>
              )}
              {viewId === view.id && (
                <motion.span
                  layoutId={`view-underline-${storageKey ?? exportFileName}`}
                  className="bg-primary absolute inset-x-1 bottom-0 h-0.5 rounded-full"
                />
              )}
            </button>
          ))}
        </div>
      )}

      {!showEmpty && (
        <DataTableToolbar
          table={table}
          searchPlaceholder={searchPlaceholder}
          hideSearch={hideSearch}
          density={prefs.density}
          onDensityChange={setPref('density')}
          layout={layout}
          layoutOptions={
            isMobile
              ? ['table', 'gallery']
              : [
                  'table',
                  ...(cardRenderer ? (['grid'] as const) : []),
                  ...(galleryAvailable ? (['gallery'] as const) : [])
                ]
          }
          onLayoutChange={
            isMobile
              ? galleryAvailable
                ? (next) =>
                    setPref('mobileLayout')(
                      next === 'gallery' ? 'gallery' : 'list'
                    )
                : undefined
              : cardRenderer || galleryAvailable
                ? setPref('layout')
                : undefined
          }
          onExport={exportScope}
          onResetLayout={() => {
            resetPrefs()
            setGrouping([])
            setSorting(initialSorting ?? [])
          }}
          isMobile={isMobile}
          toolbarEnd={toolbarEnd}
          searchRef={searchRef}
        />
      )}

      <div className="flex min-h-0 flex-1">
        <div className="@container/table relative flex min-w-0 flex-1 flex-col">
          {showEmpty ? (
            <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
              {emptyState}
            </div>
          ) : (
            <>
              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <div
                    ref={scrollRef}
                    tabIndex={-1}
                    onKeyDown={onGridKeyDown}
                    onContextMenuCapture={onContextMenuCapture}
                    className={cn(
                      'scrollbar-thin relative min-h-0 flex-1 overflow-auto outline-none transition-opacity',
                      server?.fetching && 'opacity-60'
                    )}
                  >
                    {isMobile && showGallery
                      ? renderCards('gallery')
                      : isMobile && renderMobileItem
                        ? renderCards('list')
                        : layout === 'gallery'
                          ? renderCards('gallery')
                          : layout === 'grid'
                            ? renderCards('grid')
                            : renderTable()}
                  </div>
                </ContextMenuTrigger>
                <DataTableContextMenu
                  table={table}
                  target={contextTarget}
                  rowActions={rowActions}
                  canOpenDetail={!!renderDetail}
                  onOpenDetail={(row) => openDetail(row.id)}
                  onCopy={copy}
                  onCopyRows={(rows) => copy(rowsToTsv(table, rows))}
                  onCopyCells={copyCells}
                  onExport={exportRows}
                />
              </ContextMenu>

              <SelectionBar
                count={selectedRows.length}
                onClear={() =>
                  table.toggleAllRowsSelected(false, { deselectAll: true })
                }
                onCopy={() => copy(rowsToTsv(table, selectedRows))}
                onExport={() => exportRows(selectedRows)}
                actions={bulkActions?.(selectedRows.map((row) => row.original))}
              />

              <DataTablePagination
                table={table}
                isMobile={isMobile}
                total={server?.total}
              />
            </>
          )}
        </div>
      </div>

      {renderDetail && isMobile && (
        <Drawer
          open={!!detailContent}
          onOpenChange={(open) => !open && openDetail(null)}
        >
          <DrawerContent className="h-[88svh] max-h-[88svh]">
            <DrawerTitle className="sr-only">{detailTitle}</DrawerTitle>
            <DrawerDescription className="sr-only">
              {t('details')}
            </DrawerDescription>
            <div className="min-h-0 flex-1">{detailContent}</div>
          </DrawerContent>
        </Drawer>
      )}

      {renderDetail && !isMobile && (
        <DetailSheet
          ref={detailRef}
          title={detailTitle}
          description={t('details')}
          content={detailContent}
          onClose={() => openDetail(null)}
        />
      )}

      {!showEmpty && filteredCount === 0 && null}
    </div>
  )
}

/** Detalhe por cima da página inteira, na mesma largura dos formulários. */
function DetailSheet({
  ref,
  title,
  description,
  content,
  onClose
}: {
  ref: React.RefObject<HTMLDivElement | null>
  title: string
  description: string
  content: ReactNode
  onClose: () => void
}) {
  // Mantém o último registro na tela enquanto o painel termina de fechar.
  const [shown, setShown] = useState({ title, content })
  if (content && content !== shown.content) setShown({ title, content })

  return (
    <Sheet open={!!content} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        ref={ref}
        side="right"
        showCloseButton={false}
        // Foco no painel, e não no primeiro botão (que abriria a dica dele).
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          ref.current?.focus()
        }}
        className="bg-card gap-0 p-0 outline-none data-[side=right]:w-[38rem] data-[side=right]:max-w-[92vw] data-[side=right]:sm:max-w-[92vw]"
      >
        <SheetTitle className="sr-only">{shown.title}</SheetTitle>
        <SheetDescription className="sr-only">{description}</SheetDescription>
        <div className="min-h-0 flex-1">{shown.content}</div>
      </SheetContent>
    </Sheet>
  )
}

function RowActionsMenu({ actions }: { actions: DataTableAction[] }) {
  const t = useTranslations('DataTable')
  if (actions.length === 0) return null
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('actions')}
          className="text-muted-foreground opacity-60 group-hover/row:opacity-100 data-[state=open]:opacity-100"
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {actions.map((action) => {
          const Icon = action.icon
          return (
            <div key={action.id}>
              {action.separator && <DropdownMenuSeparator />}
              <DropdownMenuItem
                disabled={action.disabled}
                variant={action.destructive ? 'destructive' : 'default'}
                onSelect={action.onSelect}
              >
                {Icon && <Icon />}
                {action.label}
                {action.shortcut && (
                  <DropdownMenuShortcut>{action.shortcut}</DropdownMenuShortcut>
                )}
              </DropdownMenuItem>
            </div>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function NoResults({ onClear }: { onClear: () => void }) {
  const t = useTranslations('DataTable')
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center">
      <div className="bg-muted flex size-10 items-center justify-center rounded-full">
        <SearchX className="text-muted-foreground size-5" />
      </div>
      <p className="text-sm font-medium">{t('noResults')}</p>
      <p className="text-muted-foreground text-xs">{t('noResultsHint')}</p>
      <Button variant="outline" size="sm" onClick={onClear} className="mt-1">
        {t('clearFilters')}
      </Button>
    </div>
  )
}

function SelectionBar({
  count,
  onClear,
  onCopy,
  onExport,
  actions
}: {
  count: number
  onClear: () => void
  onCopy: () => void
  onExport: () => void
  actions?: DataTableAction[]
}) {
  const t = useTranslations('DataTable')
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ y: 16, opacity: 0, x: '-50%' }}
          animate={{ y: 0, opacity: 1, x: '-50%' }}
          exit={{ y: 16, opacity: 0, x: '-50%' }}
          transition={{ type: 'spring', stiffness: 500, damping: 36 }}
          className="bg-foreground text-background absolute bottom-14 left-1/2 z-30 flex items-center gap-1 rounded-full py-1 pr-1 pl-4 shadow-lg"
        >
          <span className="mr-2 text-xs font-medium whitespace-nowrap tabular">
            {t('selectedCount', { count })}
          </span>
          <SelectionButton onClick={onCopy}>
            <ClipboardCopy />{' '}
            <span className="hidden sm:inline">{t('copy')}</span>
          </SelectionButton>
          <SelectionButton onClick={onExport}>
            <FileSpreadsheet />{' '}
            <span className="hidden sm:inline">{t('export')}</span>
          </SelectionButton>
          {actions?.map((action) => {
            const Icon = action.icon
            return (
              <SelectionButton
                key={action.id}
                onClick={action.onSelect}
                disabled={action.disabled}
              >
                {Icon && <Icon />}
                <span className="hidden sm:inline">{action.label}</span>
              </SelectionButton>
            )
          })}
          <SelectionButton onClick={onClear} aria-label={t('clearSelection')}>
            <X />
          </SelectionButton>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function SelectionButton(props: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...props}
      className="hover:bg-background/15 flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors disabled:opacity-40 [&_svg]:size-3.5"
    />
  )
}
