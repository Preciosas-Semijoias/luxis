'use client'

import { tagOf } from '@/lib/serial'
import { useServerPage } from '@/hooks/use-server-page'
import { useUsersPage } from '@/hooks/use-users'
import { toUsersPageParams } from '@/lib/page-params'
import { useMemo } from 'react'
import {
  Mail,
  MessageCircle,
  Package,
  Pencil,
  UserCheck,
  UserCog,
  UserX,
  Users
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { User, UserRole, UserStatus } from '@/lib/api-types'
import { formatBrPhone, phoneWhatsappHref } from '@/lib/format-phone'
import { useFormatters } from '@/lib/use-formatters'
import { cn } from '@/lib/utils'
import { useGetUserProducts } from '@/hooks/use-users'
import {
  type DataTableAction,
  DataTable
} from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import {
  DetailActions,
  DetailBody,
  DetailDivider,
  DetailField,
  DetailFooter,
  DetailHeader,
  DetailList,
  DetailListItem,
  DetailPanel,
  DetailSection,
  DetailStamp,
  DetailStats,
  DetailTotal,
  IconAction
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'
import {
  APPROVABLE_ROLES,
  type ApprovableRole,
  userFullName
} from '@/components/users/user-approval-dialogs'

export type UserRow = User & {
  fullName: string
  initials: string
  emailLabel: string
  phoneLabel: string
  cityLabel: string
}

const ROLES: UserRole[] = ['ADMIN', 'RESELLER', 'ASSISTANT', 'UNASSIGNED']
const STATUSES: UserStatus[] = ['ACTIVE', 'PENDING', 'DISABLED']

export const roleStyles: Record<UserRole, { badge: string; dot: string }> = {
  ADMIN: { badge: 'bg-badge-1 text-badge-text-1', dot: 'bg-badge-text-1' },
  RESELLER: { badge: 'bg-badge-2 text-badge-text-2', dot: 'bg-badge-text-2' },
  ASSISTANT: { badge: 'bg-badge-3 text-badge-text-3', dot: 'bg-badge-text-3' },
  UNASSIGNED: { badge: 'bg-badge-5 text-badge-text-5', dot: 'bg-badge-text-5' }
}

export const statusStyles: Record<
  UserStatus,
  { badge: string; dot: string; tone: 'success' | 'danger' | 'warning' }
> = {
  ACTIVE: {
    badge: 'bg-badge-4 text-badge-text-4',
    dot: 'bg-badge-text-4',
    tone: 'success'
  },
  DISABLED: {
    badge: 'bg-badge-6 text-badge-text-6',
    dot: 'bg-badge-text-6',
    tone: 'danger'
  },
  PENDING: {
    badge: 'bg-badge-5 text-badge-text-5',
    dot: 'bg-badge-text-5',
    tone: 'warning'
  }
}

function Pill({ className, children }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        className
      )}
    >
      {children}
    </span>
  )
}

function Avatar({
  initials,
  className
}: {
  initials: string
  className?: string
}) {
  return (
    <span
      className={cn(
        'bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
        className
      )}
    >
      {initials}
    </span>
  )
}

type UsersTableProps = {
  isLoading?: boolean
  emptyState?: React.ReactNode
  canManage: boolean
  onApprove: (user: User, role: ApprovableRole) => void
  onReject: (user: User) => void
  onEdit: (user: User) => void
  onToggleStatus: (user: User) => void
  onViewProducts: (user: User) => void
}

const INITIAL_PAGE = { page: 1, limit: 50 }

const helper = createDataTableColumnHelper<UserRow>()

export function UsersTable({
  isLoading,
  emptyState,
  canManage,
  onApprove,
  onReject,
  onEdit,
  onToggleStatus,
  onViewProducts
}: UsersTableProps) {
  const t = useTranslations('UsersTable')
  const {
    items: users,
    server,
    isLoading: isLoadingPage
  } = useServerPage({
    translate: toUsersPageParams,
    initial: INITIAL_PAGE,
    usePage: useUsersPage,
    statuses: STATUSES
  })

  const rows = useMemo<UserRow[]>(
    () =>
      users.map((user) => {
        const address = user.residence?.address
        return {
          ...user,
          fullName: userFullName(user),
          initials:
            [user.name?.value, user.surname?.value]
              .map((part) => part?.trim().slice(0, 1) ?? '')
              .join('')
              .toUpperCase() || '?',
          emailLabel: user.email?.value ?? '',
          phoneLabel: user.phone?.value ? formatBrPhone(user.phone.value) : '',
          cityLabel: [address?.city, address?.federativeUnit]
            .filter(Boolean)
            .join('/')
        }
      }),
    [users]
  )

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: Users,
          records: rows.map((row) => ({
            id: row.id,
            label: row.fullName,
            description: [t(`roles.${row.role}`), row.emailLabel]
              .filter(Boolean)
              .join(' · ')
          }))
        }
      : null
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('fullName', {
          header: t('name'),
          size: 240,
          meta: { label: t('name') },
          cell: ({ row }) => (
            <span className="flex items-center gap-2.5">
              <Avatar initials={row.original.initials} />
              <span className="truncate font-medium">
                {row.original.fullName}
              </span>
            </span>
          )
        }),
        helper.accessor('emailLabel', {
          id: 'email',
          header: t('email'),
          size: 240,
          meta: { label: t('email') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground truncate">{getValue()}</span>
          )
        }),
        helper.accessor('phoneLabel', {
          id: 'phone',
          header: t('phone'),
          size: 160,
          meta: { label: t('phone') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        }),
        helper.accessor('role', {
          header: t('role'),
          size: 150,
          meta: {
            label: t('role'),
            format: (v) => t(`roles.${v as UserRole}`),
            export: { value: (row: UserRow) => t(`roles.${row.role}`) },
            filter: {
              variant: 'select',
              options: ROLES.map((role) => ({
                value: role,
                label: t(`roles.${role}`),
                dotClassName: roleStyles[role].dot
              }))
            }
          },
          cell: ({ getValue }) => (
            <Pill className={roleStyles[getValue()]?.badge}>
              {t(`roles.${getValue()}`)}
            </Pill>
          )
        }),
        helper.accessor('status', {
          header: t('status'),
          size: 120,
          meta: {
            label: t('status'),
            format: (v) => t(`statuses.${v as UserStatus}`),
            export: { value: (row: UserRow) => t(`statuses.${row.status}`) },
            filter: {
              variant: 'select',
              options: STATUSES.map((status) => ({
                value: status,
                label: t(`statuses.${status}`),
                dotClassName: statusStyles[status].dot
              }))
            }
          },
          cell: ({ getValue }) => (
            <Pill className={statusStyles[getValue()]?.badge}>
              {t(`statuses.${getValue()}`)}
            </Pill>
          )
        }),
        helper.accessor('cityLabel', {
          enableSorting: false,
          id: 'city',
          header: t('city'),
          size: 170,
          meta: { label: t('city') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground truncate">{getValue()}</span>
          )
        })
      ]),
    [t]
  )

  const rowActions = (row: UserRow): DataTableAction[] => {
    const contact: DataTableAction[] = [
      ...(row.emailLabel
        ? [
            {
              id: 'email',
              label: t('sendEmail'),
              icon: Mail,
              separator: true,
              onSelect: () => window.open(`mailto:${row.emailLabel}`)
            }
          ]
        : []),
      ...(row.phone?.value && phoneWhatsappHref(row.phone.value)
        ? [
            {
              id: 'whatsapp',
              label: t('whatsapp'),
              icon: MessageCircle,
              onSelect: () =>
                window.open(phoneWhatsappHref(row.phone.value), '_blank')
            }
          ]
        : [])
    ]

    if (row.status === 'PENDING') {
      if (!canManage) return contact
      return [
        ...APPROVABLE_ROLES.map((role, index) => ({
          id: `approve-${role}`,
          label: t('approveAs', { role: t(`roles.${role}`) }),
          icon: UserCheck,
          primary: index === 0,
          onSelect: () => onApprove(row, role)
        })),
        {
          id: 'reject',
          label: t('reject'),
          icon: UserX,
          destructive: true,
          separator: true,
          onSelect: () => onReject(row)
        },
        ...contact
      ]
    }

    const isActive = row.status === 'ACTIVE'
    return [
      {
        id: 'products',
        label: t('viewProducts'),
        icon: Package,
        primary: row.role === 'RESELLER',
        onSelect: () => onViewProducts(row)
      },
      ...(canManage
        ? [
            {
              id: 'edit',
              label: t('editRole'),
              icon: UserCog,
              onSelect: () => onEdit(row)
            },
            {
              id: 'status',
              label: isActive ? t('deactivate') : t('activate'),
              icon: isActive ? UserX : UserCheck,
              destructive: isActive,
              onSelect: () => onToggleStatus(row)
            }
          ]
        : []),
      ...contact
    ]
  }

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey="admin-users"
      exportFileName={t('exportFileName')}
      isLoading={isLoading || isLoadingPage}
      server={server}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'fullName', desc: false }]}
      views={[
        { id: 'all', label: t('viewAll') },
        {
          id: 'pending',
          label: t('viewPending'),
          filter: (row) => row.status === 'PENDING'
        },
        {
          id: 'active',
          label: t('viewActive'),
          filter: (row) => row.status === 'ACTIVE'
        },
        {
          id: 'disabled',
          label: t('viewInactive'),
          filter: (row) => row.status === 'DISABLED'
        }
      ]}
      rowActions={rowActions}
      detailLabel={(row) => row.fullName}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <Avatar initials={row.initials} className="size-9 text-sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.fullName}</div>
            <div className="text-muted-foreground truncate text-xs">
              {row.emailLabel || row.phoneLabel}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Pill className={statusStyles[row.status]?.badge}>
              {t(`statuses.${row.status}`)}
            </Pill>
            <span className="text-muted-foreground text-xs">
              {t(`roles.${row.role}`)}
            </span>
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => (
        <UserDetail
          row={row}
          actions={rowActions(row)}
          onClose={ctx.close}
          onNext={ctx.next}
          onPrevious={ctx.previous}
          onEdit={canManage && row.status !== 'PENDING' ? onEdit : undefined}
        />
      )}
    />
  )
}

function UserDetail({
  row,
  actions,
  onClose,
  onNext,
  onPrevious,
  onEdit
}: {
  row: UserRow
  actions: DataTableAction[]
  onClose: () => void
  onNext?: () => void
  onPrevious?: () => void
  onEdit?: (user: User) => void
}) {
  const t = useTranslations('UsersTable')
  const f = useFormatters()
  const isReseller = row.role === 'RESELLER'
  const {
    data: products,
    isLoading,
    isError
  } = useGetUserProducts(isReseller ? row.id : '')

  const list = products ?? []
  const inStock = list.filter((product) => product.status !== 'SOLD')
  const soldCount = list.length - inStock.length
  const stockValue = inStock.reduce(
    (acc, product) => acc + Number(product.salePrice.value),
    0
  )
  const address = row.residence?.address
  const hasAddress = !!(address?.street || address?.city)

  return (
    <DetailPanel>
      <DetailHeader
        overline={t('overline')}
        title={
          <span className="flex items-center gap-3">
            <Avatar initials={row.initials} className="size-10 text-sm" />
            <span className="truncate">{row.fullName}</span>
          </span>
        }
        subtitle={row.emailLabel}
        onClose={onClose}
        onNext={onNext}
        onPrevious={onPrevious}
        actions={
          onEdit && (
            <IconAction label={t('editRole')} onClick={() => onEdit(row)}>
              <Pencil />
            </IconAction>
          )
        }
      />
      <DetailStats
        items={[
          {
            label: t('role'),
            value: (
              <Pill className={roleStyles[row.role]?.badge}>
                {t(`roles.${row.role}`)}
              </Pill>
            )
          },
          {
            label: t('productsWith'),
            value: isReseller ? (isLoading ? '…' : f.number(list.length)) : '—'
          },
          {
            label: t('inStock'),
            value: isReseller
              ? isLoading
                ? '…'
                : f.number(inStock.length)
              : '—'
          },
          {
            label: t('sold'),
            value: isReseller ? (isLoading ? '…' : f.number(soldCount)) : '—'
          }
        ]}
      />
      <DetailDivider />
      <DetailBody>
        <DetailSection title={t('contact')}>
          <DetailField label={t('email')} value={row.emailLabel || '—'} />
          <DetailField label={t('phone')} value={row.phoneLabel || '—'} />
        </DetailSection>
        <DetailSection title={t('address')}>
          {hasAddress ? (
            <>
              <DetailField
                label={t('street')}
                value={[address?.street, address?.number]
                  .filter(Boolean)
                  .join(', ')}
              />
              {address?.complement && (
                <DetailField
                  label={t('complement')}
                  value={address.complement}
                />
              )}
              <DetailField
                label={t('neighborhood')}
                value={address?.neighborhood || '—'}
              />
              <DetailField
                label={t('cityState')}
                value={row.cityLabel || '—'}
              />
              <DetailField
                label={t('postalCode')}
                value={address?.postalCode?.value || '—'}
              />
            </>
          ) : (
            <p className="text-muted-foreground py-2 text-sm">
              {t('noAddress')}
            </p>
          )}
        </DetailSection>
        {isReseller && (
          <DetailSection
            title={t('products')}
            aside={<span>{t('value')}</span>}
          >
            {isLoading ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                …
              </p>
            ) : isError ? (
              <p className="text-text-destructive py-6 text-center text-sm">
                {t('productsError')}
              </p>
            ) : list.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                {t('noProducts')}
              </p>
            ) : (
              <DetailList>
                {list.map((product) => (
                  <DetailListItem
                    key={product.id}
                    title={product.modelName.value}
                    subtitle={
                      <>
                        <span className="font-mono">
                          {tagOf(product.serialNumber.value)}
                        </span>
                        <span>·</span>
                        <span>{t(`productStatuses.${product.status}`)}</span>
                      </>
                    }
                    value={f.currency(product.salePrice.value)}
                  />
                ))}
              </DetailList>
            )}
          </DetailSection>
        )}
      </DetailBody>
      <DetailDivider />
      <DetailFooter>
        {isReseller && (
          <DetailTotal
            label={t('stockValue')}
            currency="R$"
            value={f.amount(stockValue)}
          />
        )}
        <DetailStamp
          tone={statusStyles[row.status]?.tone ?? 'neutral'}
          label={t(`statuses.${row.status}`)}
          description={t(`statusDescriptions.${row.status}`)}
        />
        <DetailActions actions={actions} />
      </DetailFooter>
    </DetailPanel>
  )
}
