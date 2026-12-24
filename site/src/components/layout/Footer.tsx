import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { brand } from '@/config/brand'
import { Container } from '../ui/Container'
import { legalItems } from './navItems'

type FooterProps = {
  // Link do WhatsApp vindo das configuracoes do site (backend). Sem ele, o item some.
  whatsappUrl?: string | null
  // Instagram das configuracoes do site; sem ele, o de brand.ts.
  instagramUrl?: string | null
  // Injetavel para teste; o padrao e o ano corrente.
  year?: number
}

const linkClass =
  'inline-flex min-h-11 items-center rounded-md text-text underline-offset-4 hover:underline'

export function Footer({ whatsappUrl, instagramUrl, year }: FooterProps) {
  const t = useTranslations('Footer')
  const currentYear = year ?? new Date().getFullYear()

  return (
    <footer className="mt-auto border-t border-border bg-secondary/40">
      <Container className="grid gap-8 py-10 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <p className="font-heading text-2xl font-semibold text-primary">
            {brand.name}
          </p>
          <p className="text-muted">{t('tagline')}</p>
        </div>

        {/* Contatos da administração: fora do link da revendedora. */}
        <div data-general-only>
          <h2 className="font-heading text-xl font-semibold">
            {t('contactTitle')}
          </h2>
          <ul className="mt-2 flex flex-col">
            <li>
              <a
                href={instagramUrl || brand.links.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                {t('instagram')}
              </a>
            </li>
            {whatsappUrl && (
              <li>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  {t('whatsapp')}
                </a>
              </li>
            )}
          </ul>
        </div>

        <div>
          <h2 className="font-heading text-xl font-semibold">
            {t('legalTitle')}
          </h2>
          <ul className="mt-2 flex flex-col">
            {legalItems.map((item) => (
              <li key={item.key}>
                <Link href={item.href} className={linkClass}>
                  {t(item.key)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Container>
      <div className="border-t border-border py-4">
        <Container>
          <p className="text-sm text-muted">
            © {currentYear} {brand.name}. {t('rights')}
          </p>
        </Container>
      </div>
    </footer>
  )
}
