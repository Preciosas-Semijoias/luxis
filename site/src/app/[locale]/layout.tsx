import type { Metadata } from 'next'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Cormorant_Garamond, Inter } from 'next/font/google'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { SessionProvider } from '@/components/account/SessionProvider'
import { CartDrawersProvider } from '@/components/cart/CartDrawers'
import { CartProvider } from '@/components/cart/CartProvider'
import { FavoritesLimitNotice } from '@/components/favorites/FavoritesLimitNotice'
import { FavoritesProvider } from '@/components/favorites/FavoritesProvider'
import { Footer } from '@/components/layout/Footer'
import { Header } from '@/components/layout/Header'
import { CatalogScopeProvider } from '@/components/scope/CatalogScopeProvider'
import { brand } from '@/config/brand'
import { CATALOG_SCOPE_SCRIPT } from '@/lib/catalog-scope'
import { routing } from '@/i18n/routing'
import { CampaignTheme } from '@/components/campaign/CampaignTheme'
import { getActiveCampaignSafe } from '../_lib/campaign-data'
import { getSiteSettings } from '../_lib/site-data'
import '../globals.css'

// Tipografia da marca (brand.typography): serifada nos titulos, sans no texto.
const heading = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-cormorant',
  display: 'swap'
})
const body = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap'
})

// ISR: as configuracoes do Footer (WhatsApp/Instagram) se renovam a cada 60 s.
export const revalidate = 60

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: brand.bio,
  // Sem isto o navegador pede /favicon.ico (404 no console).
  icons: { icon: { url: '/brand/avatar.webp', type: 'image/webp' } },
  openGraph: { siteName: brand.name, locale: 'pt_BR', type: 'website' }
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export default async function LocaleLayout({
  children,
  params
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params

  if (!hasLocale(routing.locales, locale)) {
    notFound()
  }
  setRequestLocale(locale)
  const t = await getTranslations('Common')
  // Falha do backend cai no fallback (brand.ts, sem WhatsApp).
  const [settings, campaign] = await Promise.all([
    getSiteSettings(),
    getActiveCampaignSafe()
  ])

  return (
    // O script abaixo pode pôr data-catalog-scope antes da hidratação.
    <html
      lang={locale}
      className={`${heading.variable} ${body.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: CATALOG_SCOPE_SCRIPT }} />
        <CampaignTheme theme={campaign?.theme} />
      </head>
      <body className="flex min-h-screen flex-col bg-background text-text antialiased">
        <NextIntlClientProvider>
          <a
            href="#conteudo"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-white"
          >
            {t('skipToContent')}
          </a>
          <SessionProvider>
            <FavoritesProvider>
              <CatalogScopeProvider>
                <CartProvider>
                  <CartDrawersProvider>
                    <Header />
                    <main
                      id="conteudo"
                      tabIndex={-1}
                      className="flex-1 outline-none"
                    >
                      {children}
                    </main>
                    <Footer
                      whatsappUrl={settings.whatsappUrl}
                      instagramUrl={settings.instagramUrl}
                    />
                    <FavoritesLimitNotice />
                  </CartDrawersProvider>
                </CartProvider>
              </CatalogScopeProvider>
            </FavoritesProvider>
          </SessionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
