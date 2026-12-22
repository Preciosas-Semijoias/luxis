'use client'

import * as React from 'react'
import { BrandMark } from '@/components/layout/brand-mark'
import {
  House,
  Package,
  Users,
  Inbox,
  ShoppingBag,
  RotateCcw,
  Repeat,
  Truck,
  Settings,
  LogOut,
  CircleHelp
} from 'lucide-react'
import { Link, usePathname, useRouter } from '@/lib/i18n/navigation'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarResizeHandle,
  useSidebar
} from '@/components/ui/sidebar'
import { attentionSignals } from '@/components/dashboard/attention'
import { SidebarNavGroup } from '@/components/layout/sidebar-nav-group'
import { useAttention } from '@/hooks/use-attention'
import { Button } from './ui/button'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/use-auth-store'
import { useTranslations } from 'next-intl'

export function ResellerSidebar({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  const router = useRouter()
  const pathname = usePathname()
  const t = useTranslations('Common')
  const tInventory = useTranslations('Inventory')
  const tCustomers = useTranslations('Customers')
  const tSales = useTranslations('Sales')
  const tReturns = useTranslations('Returns')
  const tTransfers = useTranslations('Transfers')
  const tShipments = useTranslations('Shipments')
  const tOrders = useTranslations('MyOrders')
  const tHelp = useTranslations('Help')
  const tResize = useTranslations('SidebarResize')
  const tGroups = useTranslations('ResellerSidebar')
  const { logout } = useAuthStore()
  const { setOpenMobile } = useSidebar()
  const closeMobileMenu = () => setOpenMobile(false)

  // Mesma fonte de contagem do acesso rápido e das notificações.
  const attention = useAttention('reseller')
  const signals = attentionSignals(attention.counts, attention.ctx)

  const handleLogout = () => {
    closeMobileMenu()
    logout()
    toast.success(t('LogoutSuccess'))
    router.push('/login')
  }

  const navItems = [
    {
      title: t('Dashboard'),
      routeKey: 'my-space',
      url: '/my-space',
      icon: House,
      isActive: pathname === '/my-space' || pathname.endsWith('/my-space')
    },
    {
      title: tInventory('title'),
      routeKey: 'inventory',
      url: '/my-space/inventory',
      icon: Package,
      isActive: pathname.includes('/inventory')
    },
    {
      title: tCustomers('title'),
      routeKey: 'customers',
      url: '/my-space/customers',
      icon: Users,
      isActive: pathname.includes('/customers')
    },
    {
      title: tSales('title'),
      routeKey: 'sales',
      url: '/my-space/sales',
      icon: ShoppingBag,
      isActive: pathname.includes('/sales')
    },
    {
      title: tReturns('title'),
      routeKey: 'returns',
      url: '/my-space/returns',
      icon: RotateCcw,
      isActive: pathname.includes('/returns')
    },
    {
      title: tTransfers('title'),
      routeKey: 'transfers',
      url: '/my-space/transfers',
      icon: Repeat,
      isActive: pathname.includes('/transfers')
    },
    {
      title: tOrders('title'),
      routeKey: 'orders',
      url: '/my-space/orders',
      icon: Inbox,
      isActive: pathname.includes('/orders')
    },
    {
      title: tShipments('title'),
      routeKey: 'shipments',
      url: '/my-space/shipments',
      icon: Truck,
      isActive: pathname.includes('/shipments')
    }
  ]

  const byKey = (...keys: string[]) =>
    keys
      .map((key) => navItems.find((item) => item.routeKey === key))
      .filter((item): item is (typeof navItems)[number] => !!item)
  const groups = [
    { key: 'home', label: undefined, items: byKey('my-space') },
    {
      key: 'stock',
      label: tGroups('groupStock'),
      items: byKey('inventory', 'shipments', 'transfers', 'returns')
    },
    {
      key: 'sales',
      label: tGroups('groupSales'),
      items: byKey('sales', 'customers', 'orders')
    }
  ]

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href={'/my-space'} onClick={closeMobileMenu}>
                <BrandMark>
                  <div className="bg-primary text-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
                    <Package className="size-4" />
                  </div>
                </BrandMark>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="font-semibold">Preciosas Semijoias</span>
                  <span className="text-muted-foreground">
                    {t('ResellerArea')}
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarNavGroup
            key={group.key}
            id={`reseller:${group.key}`}
            label={group.label}
            items={group.items.map((item) => ({
              ...item,
              signals: signals[item.routeKey]
            }))}
            onNavigate={closeMobileMenu}
          />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={pathname.includes('/my-space/help')}
            >
              <Link href={'/my-space/help'} onClick={closeMobileMenu}>
                <CircleHelp className="size-4" />
                <span>{tHelp('title')}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link href={'/my-space/settings'} onClick={closeMobileMenu}>
                <Settings className="size-4" />
                <span>{t('Settings')}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <Button
              variant="ghost"
              className="w-full justify-start"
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
