'use client'

import { useCallback, useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type {
  AuditChangeDto,
  AuditEntryDto,
  GetAuditLogParams
} from '@/api/model'
import {
  type DataTableServerQuery,
  DataTable
} from '@/components/data-table/data-table'
import {
  DetailBody,
  DetailHeader,
  DetailRow,
  DetailSection
} from '@/components/data-table/detail-panel'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import { useAuditLog } from '@/hooks/use-audit-log'
import { useGetUsers } from '@/hooks/use-users'
import { actionLabel, AUDIT_ENTITIES, entityLabel } from '@/lib/audit-labels'
import { useFormatters } from '@/lib/use-formatters'

const asList = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.length ? value.map(String) : undefined

/** Estado da tabela (modo servidor) → parâmetros de `GET /audit-log`. */
export function toAuditLogParams(
  query: DataTableServerQuery
): GetAuditLogParams {
  const params: GetAuditLogParams = {
    page: query.pageIndex + 1,
    limit: query.pageSize
  }
  if (query.viewId === 'change') params.kind = 'CHANGE'
  if (query.viewId === 'access') params.kind = 'ACCESS'

  const filter = (id: string) =>
    query.columnFilters.find((entry) => entry.id === id)?.value
  const actorId = asList(filter('actorName'))
  if (actorId) params.actorId = actorId
  const entity = asList(filter('records'))
  if (entity) params.entity = entity

  // O filtro entrega o dia local; o final inclui o dia inteiro.
  const range = filter('occurredAt') as
    | { from?: string; to?: string }
    | undefined
  if (range?.from) {
    params.from = new Date(`${range.from}T00:00:00`).toISOString()
  }
  if (range?.to) {
    params.to = new Date(`${range.to}T23:59:59.999`).toISOString()
  }
  return params
}

const text = (value: unknown): string =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

/** Campos a mostrar: o que mudou; em criação e exclusão, o que havia. */
function fieldsOf(change: AuditChangeDto): [string, unknown, unknown][] {
  const before = (change.before ?? {}) as Record<string, unknown>
  const after = (change.after ?? {}) as Record<string, unknown>
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) =>
      change.op === 'UPDATE'
        ? JSON.stringify(before[key]) !== JSON.stringify(after[key])
        : (before[key] ?? after[key] ?? null) !== null
    )
    .map((key) => [key, before[key], after[key]])
}

const helper = createDataTableColumnHelper<AuditEntryDto>()

/** Histórico de ações: quem fez o quê, quando, de onde e o que era antes. */
export function HistoryTab() {
  const t = useTranslations('History')
  const f = useFormatters()
  const locale = useLocale()
  // Na lista, sem o ano (o histórico vai só até 12 meses; o detalhe mostra tudo).
  const shortWhen = useMemo(() => {
    const format = new Intl.DateTimeFormat(
      locale === 'en' ? 'en-US' : 'pt-BR',
      {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }
    )
    return (value: string) => format.format(new Date(value))
  }, [locale])
  const { data: users } = useGetUsers()

  const [query, setQuery] = useState<DataTableServerQuery>()
  const onQueryChange = useCallback(
    (next: DataTableServerQuery) => setQuery(next),
    []
  )
  const params = useMemo(
    () => (query ? toAuditLogParams(query) : { page: 1, limit: 50 }),
    [query]
  )
  const { data: page, isLoading, isFetching } = useAuditLog(params, !!query)

  const server = useMemo(
    () => ({
      total: page?.total ?? 0,
      fetching: isFetching,
      onQueryChange,
      // O total por aba não é conhecido: sem contador.
      viewCounts: {}
    }),
    [page?.total, isFetching, onQueryChange]
  )

  const who = useCallback(
    (entry: AuditEntryDto) => {
      if (entry.actorName) return String(entry.actorName)
      if (entry.actorType === 'SYSTEM') return t('system')
      if (entry.actorType === 'CUSTOMER') return t('customer')
      return t('anonymous')
    },
    [t]
  )
  const records = useCallback(
    (entry: AuditEntryDto) =>
      [...new Set(entry.changes.map((c) => entityLabel(c.entity, t)))].join(
        ', '
      ),
    [t]
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('occurredAt', {
          header: t('when'),
          size: 115,
          enableSorting: false,
          meta: {
            label: t('when'),
            filter: { variant: 'date' },
            format: (v) => f.dateTime(v as string)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{shortWhen(getValue())}</span>
          )
        }),
        helper.accessor((row) => who(row), {
          id: 'actorName',
          header: t('who'),
          size: 160,
          enableSorting: false,
          meta: {
            label: t('who'),
            filter: {
              variant: 'select',
              options: (users ?? []).map((user) => ({
                value: user.id,
                label: `${user.name.value} ${user.surname.value}`
              }))
            }
          },
          cell: ({ getValue }) => (
            <span className="truncate font-medium">{getValue()}</span>
          )
        }),
        helper.accessor((row) => actionLabel(row, t), {
          id: 'action',
          header: t('action'),
          size: 230,
          enableSorting: false,
          meta: { label: t('action') },
          cell: ({ getValue }) => <span className="truncate">{getValue()}</span>
        }),
        helper.accessor((row) => records(row), {
          id: 'records',
          header: t('records'),
          size: 110,
          enableSorting: false,
          meta: {
            label: t('records'),
            filter: {
              variant: 'select',
              options: AUDIT_ENTITIES.map((table) => ({
                value: table,
                label: t(`entities.${table}`)
              }))
            }
          },
          cell: ({ getValue, row }) => (
            <span className="text-muted-foreground truncate">
              {getValue()}
              {row.original.changeCount > 1
                ? ` (${row.original.changeCount})`
                : ''}
            </span>
          )
        }),
        helper.accessor((row) => String(row.ip ?? '—'), {
          id: 'ip',
          header: t('ip'),
          size: 105,
          enableSorting: false,
          meta: { label: t('ip') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        })
      ]),
    [t, f, shortWhen, users, who, records]
  )

  return (
    // A tabela ocupa a altura do pai: o painel das configurações rola por fora.
    <div className="flex h-[70dvh] min-h-96 flex-col overflow-hidden rounded-lg border">
      <DataTable
        data={page?.items ?? []}
        columns={columns}
        getRowId={(row) => row.id}
        storageKey="audit-log"
        exportFileName={t('exportFileName')}
        isLoading={isLoading || !query}
        server={server}
        hideSearch
        enableRowSelection={false}
        views={[
          { id: 'all', label: t('viewAll') },
          { id: 'change', label: t('viewChanges') },
          { id: 'access', label: t('viewAccess') }
        ]}
        detailLabel={(row) => actionLabel(row, t)}
        renderDetail={(row, context) => (
          <>
            <DetailHeader
              overline={f.dateTime(row.occurredAt)}
              title={actionLabel(row, t)}
              subtitle={who(row)}
              onClose={context.close}
              onPrevious={context.previous}
              onNext={context.next}
            />
            <DetailBody>
              <DetailSection>
                <DetailRow label={t('ip')} value={String(row.ip ?? '—')} />
                <DetailRow
                  label={t('route')}
                  value={String(row.route ?? row.action)}
                />
              </DetailSection>
              {row.changes.map((change, index) => {
                const title = `${entityLabel(change.entity, t)} · ${t(`ops.${change.op}`)}`
                return (
                  <DetailSection
                    key={`${change.entityId}-${index}`}
                    title={title}
                  >
                    <fieldset aria-label={title} className="space-y-1">
                      {fieldsOf(change).map(([field, before, after]) => (
                        <div
                          key={field}
                          className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 text-sm"
                        >
                          <span className="text-muted-foreground break-all">
                            {field}
                          </span>
                          <span className="break-all">
                            {change.op !== 'INSERT' && (
                              <span
                                className={
                                  change.op === 'UPDATE'
                                    ? 'text-muted-foreground line-through'
                                    : undefined
                                }
                              >
                                {text(before)}
                              </span>
                            )}
                            {change.op === 'UPDATE' && ' → '}
                            {change.op !== 'DELETE' && (
                              <span>{text(after)}</span>
                            )}
                          </span>
                        </div>
                      ))}
                    </fieldset>
                  </DetailSection>
                )
              })}
              {row.changeCount > row.changes.length && (
                <p className="text-muted-foreground py-2 text-sm">
                  {t('moreChanges', {
                    count: row.changeCount - row.changes.length
                  })}
                </p>
              )}
            </DetailBody>
          </>
        )}
        renderMobileItem={(row) => (
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">{actionLabel(row, t)}</span>
            <span className="text-muted-foreground text-xs">
              {who(row)} · {f.dateTime(row.occurredAt)}
            </span>
          </span>
        )}
      />
    </div>
  )
}
