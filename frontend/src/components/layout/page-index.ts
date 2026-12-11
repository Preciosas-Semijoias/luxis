import {
  ArrowLeftRight,
  BarChart3,
  Box,
  CircleHelp,
  Cog,
  FileBox,
  GalleryHorizontalEnd,
  Inbox,
  Megaphone,
  Package,
  PackageOpen,
  PackagePlus,
  type LucideIcon,
  Repeat,
  ShieldAlert,
  RotateCcw,
  Tag,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  Undo2,
  UserRound,
  Users
} from 'lucide-react'

export type PageArea = 'admin' | 'reseller'

export type PageEntry = {
  /** Chave em `PageIndex.<id>` (title, description, keywords). */
  id: string
  href: string
  icon: LucideIcon
  group: 'overview' | 'registers' | 'operations' | 'people' | 'support'
  /** Atalhos de criação que a página entende via `?new=1`. */
  createHref?: string
  /** Só ADMIN vê a página no ⌘K. */
  adminOnly?: boolean
}

/**
 * Índice das páginas por área. Os títulos que saíram da tela (breadcrumbs e
 * cabeçalhos de card) viraram metadados em `PageIndex.*.keywords` para a
 * busca fuzzy do ⌘K.
 */
export const PAGE_INDEX: Record<PageArea, PageEntry[]> = {
  admin: [
    { id: 'dashboard', href: '/home', icon: BarChart3, group: 'overview' },
    {
      id: 'suppliers',
      href: '/home/suppliers',
      icon: Store,
      group: 'registers',
      createHref: '/home/suppliers?new=1'
    },
    {
      id: 'models',
      href: '/home/models',
      icon: FileBox,
      group: 'registers',
      createHref: '/home/models?new=1'
    },
    {
      id: 'catalog',
      href: '/home/catalog',
      icon: GalleryHorizontalEnd,
      group: 'registers',
      adminOnly: true
    },
    {
      id: 'promotions',
      href: '/home/promotions',
      icon: Tag,
      group: 'registers',
      adminOnly: true
    },
    {
      id: 'campaigns',
      href: '/home/campaigns',
      icon: Megaphone,
      group: 'registers',
      adminOnly: true
    },
    {
      id: 'batches',
      href: '/home/batches',
      icon: PackageOpen,
      group: 'registers',
      createHref: '/home/batches/create'
    },
    { id: 'products', href: '/home/products', icon: Box, group: 'registers' },
    {
      id: 'shipments',
      href: '/home/shipments',
      icon: Truck,
      group: 'operations',
      createHref: '/home/shipments?new=1'
    },
    {
      id: 'sales',
      href: '/home/sales',
      icon: ShoppingBag,
      group: 'operations',
      createHref: '/home/sales/create'
    },
    {
      id: 'returns',
      href: '/home/returns',
      icon: Undo2,
      group: 'operations',
      createHref: '/home/returns?new=1'
    },
    {
      id: 'transfers',
      href: '/home/transfers',
      icon: ArrowLeftRight,
      group: 'operations',
      createHref: '/home/transfers?new=1'
    },
    {
      id: 'quality',
      href: '/home/quality',
      icon: ShieldAlert,
      group: 'operations'
    },
    { id: 'orders', href: '/home/orders', icon: Inbox, group: 'operations' },
    { id: 'users', href: '/home/users', icon: Users, group: 'people' },
    {
      id: 'customers',
      href: '/home/customers',
      icon: UserRound,
      group: 'people'
    },
    { id: 'help', href: '/home/help', icon: CircleHelp, group: 'support' },
    { id: 'settings', href: '/home/settings', icon: Cog, group: 'support' },
    {
      id: 'batchCreate',
      href: '/home/batches/create',
      icon: PackagePlus,
      group: 'registers'
    },
    {
      id: 'saleCreate',
      href: '/home/sales/create',
      icon: ShoppingCart,
      group: 'operations'
    }
  ],
  reseller: [
    { id: 'dashboard', href: '/my-space', icon: BarChart3, group: 'overview' },
    {
      id: 'inventory',
      href: '/my-space/inventory',
      icon: Package,
      group: 'registers'
    },
    {
      id: 'customers',
      href: '/my-space/customers',
      icon: UserRound,
      group: 'people',
      createHref: '/my-space/customers?new=1'
    },
    {
      id: 'orders',
      href: '/my-space/orders',
      icon: Inbox,
      group: 'people'
    },
    {
      id: 'sales',
      href: '/my-space/sales',
      icon: ShoppingBag,
      group: 'operations',
      createHref: '/my-space/sales/create'
    },
    {
      id: 'returns',
      href: '/my-space/returns',
      icon: RotateCcw,
      group: 'operations',
      createHref: '/my-space/returns?new=1'
    },
    {
      id: 'transfers',
      href: '/my-space/transfers',
      icon: Repeat,
      group: 'operations',
      createHref: '/my-space/transfers?new=1'
    },
    {
      id: 'shipments',
      href: '/my-space/shipments',
      icon: Truck,
      group: 'operations'
    },
    { id: 'help', href: '/my-space/help', icon: CircleHelp, group: 'support' },
    {
      id: 'settings',
      href: '/my-space/settings',
      icon: Cog,
      group: 'support'
    },
    {
      id: 'saleCreate',
      href: '/my-space/sales/create',
      icon: ShoppingCart,
      group: 'operations'
    }
  ]
}
