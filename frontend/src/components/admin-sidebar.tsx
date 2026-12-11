'use client'

import * as React from 'react'
import {
  ArrowLeftRight,
  House,
  Box,
  CircleHelp,
  Cog,
  FileBox,
  LogOut,
  PackageOpen,
  ShoppingBag,
  Sparkle,
  Store,
  Truck,
  Undo2,
  Users
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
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
import { useAuthStore } from '@/stores/use-auth-store'
import { useAttention } from '@/hooks/use-attention'
import {
  type AttentionSignal,
  attentionSignals
} from '@/components/dashboard/attention'
import { SidebarSignals } from '@/components/dashboard/attention-ui'

type NavItem = {
  title: string
  url: string
  icon: React.ComponentType<{ className?: string }>
  isActive: boolean
  /** Contadores ao lado do nome (pendências, atrasos, avisos). */
  signals?: AttentionSignal[]
}

type NavGroup = {
  key: string
  label?: string
  items: NavItem[]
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

  const tResize = useTranslations('SidebarResize')
  const { logout } = useAuthStore()
  const { setOpenMobile } = useSidebar()

  // Mesma fonte de contagem do acesso rápido e das notificações.
  const attention = useAttention('admin')
  const signals = attentionSignals(attention.counts, attention.ctx)

  const handleLogout = () => {
    logout()
    toast.success(t('LogoutSuccess'))
    router.push('/admin-login')
  }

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
      key: 'registers',
      label: tSidebar('groupRegisters'),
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
        }
      ]
    },
    {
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
        }
      ]
    }
  ]

  const closeMobileMenu = () => setOpenMobile(false)

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/home" onClick={closeMobileMenu}>
                <div className="flex aspect-square border size-8 items-center justify-center rounded-lg">
                  <Sparkle
                    className="fill-primary dark:fill-foreground size-4 stroke-primary dark:stroke-foreground"
                    strokeWidth={1}
                  />
                </div>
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
          <SidebarGroup key={group.key} className="py-1">
            {group.label && (
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      asChild
                      isActive={item.isActive}
                      className="min-h-11 md:min-h-8"
                    >
                      <Link
                        href={item.url as '/home'}
                        className="flex justify-between"
                        onClick={closeMobileMenu}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <item.icon className="size-4 shrink-0" />
                          <span className="truncate">{item.title}</span>
                        </div>
                        <SidebarSignals signals={item.signals} />
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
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
