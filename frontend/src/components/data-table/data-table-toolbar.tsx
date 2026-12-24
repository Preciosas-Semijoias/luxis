'use client'

import { useEffect, useRef, useState } from 'react'
import type { RowData } from '@tanstack/react-table'
import {
  Columns3,
  Download,
  FileSpreadsheet,
  GalleryVertical,
  LayoutGrid,
  ListFilter,
  Rows3,
  RotateCcw,
  Search,
  Settings2,
  Ungroup,
  X
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger
} from '@/components/ui/drawer'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { DataTableColumnFilter } from '@/components/data-table/data-table-filters'
import {
  getColumnLabel,
  type DataTableInstance
} from '@/components/data-table/features'

export type DataTableDensity = 'compact' | 'comfortable'
export type DataTableLayout = 'table' | 'grid' | 'gallery'

type ToolbarProps<TData extends RowData> = {
  table: DataTableInstance<TData>
  searchPlaceholder?: string
  hideSearch?: boolean
  density: DataTableDensity
  onDensityChange: (density: DataTableDensity) => void
  layout: DataTableLayout
  onLayoutChange?: (layout: DataTableLayout) => void
  /** Modos oferecidos no seletor (padrão: tabela e cards). */
  layoutOptions?: DataTableLayout[]
  onExport: (scope: 'all' | 'selection' | 'page') => void
  onResetLayout: () => void
  isMobile: boolean
  toolbarEnd?: React.ReactNode
  searchRef?: React.RefObject<HTMLInputElement | null>
}

function SearchInput<TData extends RowData>({
  table,
  placeholder,
  inputRef,
  className
}: {
  table: DataTableInstance<TData>
  placeholder: string
  inputRef?: React.RefObject<HTMLInputElement | null>
  className?: string
}) {
  const t = useTranslations('DataTable')
  const external = (table.state.globalFilter as string) ?? ''
  const [value, setValue] = useState(external)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => setValue(external), [external])

  const update = (next: string) => {
    setValue(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => table.setGlobalFilter(next), 120)
  }

  return (
    <InputGroup className={cn('h-8 bg-background', className)}>
      <InputGroupAddon>
        <Search />
      </InputGroupAddon>
      <InputGroupInput
        ref={inputRef}
        value={value}
        onChange={(e) => update(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            update('')
            e.currentTarget.blur()
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <InputGroupAddon align="inline-end">
        {value ? (
          <InputGroupButton
            size="icon-xs"
            aria-label={t('clear')}
            onClick={() => update('')}
          >
            <X />
          </InputGroupButton>
        ) : (
          <Kbd className="hidden md:inline-flex">/</Kbd>
        )}
      </InputGroupAddon>
    </InputGroup>
  )
}

function ExportMenu<TData extends RowData>({
  table,
  onExport,
  compact
}: {
  table: DataTableInstance<TData>
  onExport: ToolbarProps<TData>['onExport']
  compact?: boolean
}) {
  const t = useTranslations('DataTable')
  const selected = table.getSelectedRowModel().rows.length
  const filtered = table.getFilteredRowModel().rows.length

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size={compact ? 'icon' : 'sm'}
          className={cn(!compact && 'h-8')}
          aria-label={t('export')}
        >
          <Download />
          {!compact && t('export')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
          {t('exportHint')}
        </DropdownMenuLabel>
        <DropdownMenuItem
          disabled={selected === 0}
          onSelect={() => onExport('selection')}
        >
          <FileSpreadsheet />
          {t('exportSelection', { count: selected })}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onExport('all')}>
          <FileSpreadsheet />
          {t('exportAll', { count: filtered })}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onExport('page')}>
          <FileSpreadsheet />
          {t('exportPage')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ViewOptions<TData extends RowData>({
  table,
  density,
  onDensityChange,
  onResetLayout
}: Pick<
  ToolbarProps<TData>,
  'table' | 'density' | 'onDensityChange' | 'onResetLayout'
>) {
  const t = useTranslations('DataTable')
  const columns = table
    .getAllLeafColumns()
    .filter((column) => column.getCanHide())

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8">
          <Settings2 />
          {t('view')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex items-center gap-2">
          <Columns3 className="size-4" /> {t('columns')}
        </DropdownMenuLabel>
        <div className="scrollbar-thin max-h-64 overflow-y-auto">
          {columns.map((column) => (
            <DropdownMenuCheckboxItem
              key={column.id}
              checked={column.getIsVisible()}
              onCheckedChange={(value) => column.toggleVisibility(!!value)}
              onSelect={(e) => e.preventDefault()}
            >
              {getColumnLabel(column)}
            </DropdownMenuCheckboxItem>
          ))}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="flex items-center gap-2">
          <Rows3 className="size-4" /> {t('density')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={density}
          onValueChange={(value) => onDensityChange(value as DataTableDensity)}
        >
          <DropdownMenuRadioItem value="compact">
            {t('densityCompact')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="comfortable">
            {t('densityComfortable')}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onResetLayout}>
          <RotateCcw />
          {t('resetLayout')}
          <DropdownMenuShortcut />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DataTableToolbar<TData extends RowData>({
  table,
  searchPlaceholder,
  hideSearch,
  density,
  onDensityChange,
  layout,
  onLayoutChange,
  layoutOptions = ['table', 'grid'],
  onExport,
  onResetLayout,
  isMobile,
  toolbarEnd,
  searchRef
}: ToolbarProps<TData>) {
  const t = useTranslations('DataTable')
  const filterColumns = table
    .getAllLeafColumns()
    .filter((column) => column.columnDef.meta?.filter && column.getCanFilter())
  const activeFilters = table.state.columnFilters.length
  const isFiltered = activeFilters > 0 || !!table.state.globalFilter
  const grouping = table.state.grouping
  const placeholder = searchPlaceholder ?? t('search')

  const reset = () => {
    table.resetColumnFilters(true)
    table.setGlobalFilter('')
  }

  if (isMobile) {
    return (
      <div className="flex items-center gap-2 border-b px-3 py-2">
        {!hideSearch && (
          <SearchInput
            table={table}
            placeholder={placeholder}
            inputRef={searchRef}
            className="h-10 flex-1"
          />
        )}
        {filterColumns.length > 0 && (
          <Drawer>
            <DrawerTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="relative"
                aria-label={t('filters')}
              >
                <ListFilter />
                {activeFilters > 0 && (
                  <Badge className="absolute -top-1.5 -right-1.5 size-5 rounded-full p-0 text-[10px]">
                    {activeFilters}
                  </Badge>
                )}
              </Button>
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>{t('filters')}</DrawerTitle>
              </DrawerHeader>
              <div className="flex flex-wrap gap-2 px-4 pb-6">
                {filterColumns.map((column) => (
                  <DataTableColumnFilter key={column.id} column={column} />
                ))}
                {isFiltered && (
                  <Button variant="ghost" size="sm" onClick={reset}>
                    <X /> {t('clearFilters')}
                  </Button>
                )}
              </div>
            </DrawerContent>
          </Drawer>
        )}
        {toolbarEnd}
        {onLayoutChange && layoutOptions.includes('gallery') && (
          <Button
            variant="outline"
            size="icon"
            aria-label={
              layout === 'gallery' ? t('layoutTable') : t('layoutGallery')
            }
            onClick={() =>
              onLayoutChange(layout === 'gallery' ? 'table' : 'gallery')
            }
          >
            {layout === 'gallery' ? <Rows3 /> : <GalleryVertical />}
          </Button>
        )}
        <ExportMenu table={table} onExport={onExport} compact />
      </div>
    )
  }

  return (
    <div className="flex min-h-12 items-center gap-2 border-b px-4 py-2">
      {!hideSearch && (
        <SearchInput
          table={table}
          placeholder={placeholder}
          inputRef={searchRef}
          className="w-56 shrink-0 lg:w-64"
        />
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
        {filterColumns.map((column) => (
          <DataTableColumnFilter key={column.id} column={column} />
        ))}
        {isFiltered && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-8 shrink-0"
            onClick={reset}
          >
            {t('clearFilters')}
            <X />
          </Button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {grouping.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            className="h-8 rounded-full"
            onClick={() => table.resetGrouping(true)}
            title={t('ungroup')}
          >
            <Ungroup />
            {t('groupedBy', {
              column: grouping
                .map((id: string) => {
                  const column = table.getColumn(id)
                  return column ? getColumnLabel(column) : id
                })
                .join(', ')
            })}
            <X />
          </Button>
        )}
        {toolbarEnd}
        <ExportMenu table={table} onExport={onExport} />
        <ViewOptions
          table={table}
          density={density}
          onDensityChange={onDensityChange}
          onResetLayout={onResetLayout}
        />
        {onLayoutChange && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={layout}
            onValueChange={(value) =>
              value && onLayoutChange(value as DataTableLayout)
            }
          >
            {layoutOptions.includes('table') && (
              <ToggleGroupItem value="table" aria-label={t('layoutTable')}>
                <Rows3 />
              </ToggleGroupItem>
            )}
            {layoutOptions.includes('grid') && (
              <ToggleGroupItem value="grid" aria-label={t('layoutGrid')}>
                <LayoutGrid />
              </ToggleGroupItem>
            )}
            {layoutOptions.includes('gallery') && (
              <ToggleGroupItem value="gallery" aria-label={t('layoutGallery')}>
                <GalleryVertical />
              </ToggleGroupItem>
            )}
          </ToggleGroup>
        )}
      </div>
    </div>
  )
}
