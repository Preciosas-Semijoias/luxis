'use client'

import * as React from 'react'
import { BrandMark } from '@/components/layout/brand-mark'
import {
  ArrowLeftRight,
  House,
  Box,
  CircleHelp,
  Cog,
  FileBox,
  GalleryHorizontalEnd,
  Globe,
  Inbox,
  LogOut,
  PackageOpen,
  ShieldAlert,
  ShoppingBag,
  Sparkle,
  Store,
  Megaphone,
  Tag,
  Truck,
  Undo2,
  UserRound,
  Users
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarResizeHandle,
  SidebarSeparator,
  useSidebar
} from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Link, usePathname, useRouter } from '@/lib/i18n/navigation'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'
import { useAttention } from '@/hooks/use-attention'
import { attentionSignals } from '@/components/dashboard/attention'
import {
  SidebarNavGroup,
  type SidebarNavItem
} from '@/components/layout/sidebar-nav-group'

type NavGroup = {
  key: string
  label?: string
  items: SidebarNavItem[]
}

export function AdminSidebar({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  const router = useRouter()
  const pathname = usePathname()
  const t = useTranslations('Common')
  const tSidebar = useTranslations('AdminSidebar')

  const tProducts = useTranslations('Admin-Products')
  const tUsers = useTranslations('Admin-Users')
  const tSales = useTranslations('Admin-Sales')
  const tBatches = useTranslations('Admin-Batches')
  const tSuppliers = useTranslations('Admin-Suppliers')
  const tShipments = useTranslations('Admin-Shipments')
  const tReturns = useTranslations('Admin-Returns')
  const tTransfers = useTranslations('Admin-Transfers')
  const tModels = useTranslations('Admin-Models')
  const tOrders = useTranslations('AdminOrders')
  const tCatalog = useTranslations('CatalogPage')
  const tPromotions = useTranslations('Promotions')
  const tCampaigns = useTranslations('Campaigns')

  const tResize = useTranslations('SidebarResize')
  const { logout } = useAuthStore()
  const role = useAuthStore((state) => state.user?.role)
  const isAdmin = role === 'ADMIN'
  const { setOpenMobile } = useSidebar()

  // Mesma fonte de contagem do acesso rápido e das notificações.
  const attention = useAttention('admin')
  const signals = attentionSignals(attention.counts, attention.ctx)

  const handleLogout = () => {
    logout()
    toast.success(t('LogoutSuccess'))
    router.push('/admin-login')
  }

  const ordersItem: SidebarNavItem[] = isAdmin
    ? [
        {
          title: tOrders('title'),
          url: '/home/orders',
          icon: Inbox,
          isActive: pathname.includes('/home/orders')
        }
      ]
    : []

  // Catálogo do site: só ADMIN (publicação, destaque, ordem e galeria)
  const catalogItem: SidebarNavItem[] = isAdmin
    ? [
        {
          title: tCatalog('title'),
          url: '/home/catalog',
          icon: GalleryHorizontalEnd,
          isActive: pathname.includes('/home/catalog')
        }
      ]
    : []

  // Promoções: só ADMIN (a revendedora vê o preço promocional no catálogo e nos pedidos)
  const promotionsItem: SidebarNavItem[] = isAdmin
    ? [
        {
          title: tPromotions('title'),
          url: '/home/promotions',
          icon: Tag,
          isActive: pathname.includes('/home/promotions')
        }
      ]
    : []

  // Campanhas sazonais: só ADMIN (tema, cabeçalho e home do site)
  const campaignsItem: SidebarNavItem[] = isAdmin
    ? [
        {
          title: tCampaigns('title'),
          url: '/home/campaigns',
          icon: Megaphone,
          isActive: pathname.includes('/home/campaigns')
        }
      ]
    : []

  // Qualidade: ADMIN e ASSISTANT (a regra de acesso é a mesma da tela e do backend).
  const qualityItem: SidebarNavItem[] = can(role, 'read', 'quality')
    ? [
        {
          title: tSidebar('quality'),
          url: '/home/quality',
          icon: ShieldAlert,
          isActive: pathname.includes('/home/quality')
        }
      ]
    : []

  const groups: NavGroup[] = [
    {
      key: 'main',
      items: [
        {
          title: t('Dashboard'),
          url: '/home',
          icon: House,
          isActive: pathname === '/home' || pathname.endsWith('/home')
        }
      ]
    },
    {
      // O que existe fisicamente: quem fornece, o que se vende, lotes e peças.
      key: 'stock',
      label: tSidebar('groupStock'),
      items: [
        {
          title: tSuppliers('title'),
          url: '/home/suppliers',
          icon: Store,
          isActive: pathname.includes('/home/suppliers')
        },
        {
          title: tModels('title'),
          url: '/home/models',
          icon: FileBox,
          isActive: pathname.includes('/home/models')
        },
        {
          title: tBatches('title'),
          url: '/home/batches',
          icon: PackageOpen,
          isActive: pathname.includes('/home/batches')
        },
        {
          title: tProducts('title'),
          url: '/home/products',
          icon: Box,
          isActive: pathname.includes('/home/products'),
          signals: signals.products
        },
        ...qualityItem
      ]
    },
    {
      // A vitrine do site e o que chega por ela (só ADMIN).
      key: 'online',
      label: tSidebar('groupOnline'),
      items: [
        ...ordersItem,
        ...catalogItem,
        ...promotionsItem,
        ...campaignsItem
      ]
    },
    {
      // A operação com as revendedoras: remessas, vendas, devoluções e transferências.
      key: 'resellers',
      label: tSidebar('groupResellers'),
      items: [
        {
          title: tShipments('title'),
          url: '/home/shipments',
          icon: Truck,
          isActive: pathname.includes('/home/shipments'),
          signals: signals.shipments
        },
        {
          title: tSales('title'),
          url: '/home/sales',
          icon: ShoppingBag,
          isActive: pathname.includes('/home/sales'),
          signals: signals.sales
        },
        {
          title: tReturns('title'),
          url: '/home/returns',
          icon: Undo2,
          isActive: pathname.includes('/home/returns'),
          signals: signals.returns
        },
        {
          title: tTransfers('title'),
          url: '/home/transfers',
          icon: ArrowLeftRight,
          isActive: pathname.includes('/home/transfers'),
          signals: signals.transfers
        }
      ]
    },
    {
      key: 'people',
      label: tSidebar('groupPeople'),
      items: [
        {
          title: tUsers('title'),
          url: '/home/users',
          icon: Users,
          isActive: pathname.includes('/home/users'),
          signals: signals.users
        },
        {
          title: tSidebar('customers'),
          url: '/home/customers',
          icon: UserRound,
          isActive: pathname.includes('/home/customers')
        }
      ]
    }
  ].filter((group) => group.items.length > 0)

  const closeMobileMenu = () => setOpenMobile(false)

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/home" onClick={closeMobileMenu}>
                <BrandMark>
                  <div className="flex aspect-square border size-8 items-center justify-center rounded-lg">
                    <Sparkle
                      className="fill-primary dark:fill-foreground size-4 stroke-primary dark:stroke-foreground"
                      strokeWidth={1}
                    />
                  </div>
                </BrandMark>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">
                    Preciosas Semijoias
                  </span>
                  <span className="truncate text-xs">{t('AdminArea')}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent className="mt-2">
        {groups.map((group) => (
          <SidebarNavGroup
            key={group.key}
            id={`admin:${group.key}`}
            label={group.label}
            items={group.items}
            onNavigate={closeMobileMenu}
          />
        ))}
      </SidebarContent>
      <SidebarSeparator />
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={pathname.includes('/home/help')}
              className="min-h-11 md:min-h-8"
            >
              <Link href="/home/help" onClick={closeMobileMenu}>
                <CircleHelp className="size-4" />
                <span>{tSidebar('help')}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {isAdmin && (
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname.includes('/home/site-settings')}
                className="min-h-11 md:min-h-8"
              >
                <Link href="/home/site-settings" onClick={closeMobileMenu}>
                  <Globe className="size-4" />
                  <span>{tSidebar('siteSettings')}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={pathname.includes('/home/settings')}
              className="min-h-11 md:min-h-8"
            >
              <Link href="/home/settings" onClick={closeMobileMenu}>
                <Cog className="size-4" />
                <span>{t('Settings')}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <Button
              variant="ghost"
              className="min-h-11 w-full justify-start md:min-h-9"
              onClick={handleLogout}
            >
              <LogOut className="mr-2 size-4" />
              <span>{t('Logout')}</span>
            </Button>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarResizeHandle label={tResize('label')} hint={tResize('hint')} />
    </Sidebar>
  )
}
