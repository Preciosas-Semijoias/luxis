import type { ReactNode } from 'react'
import type { PublicCampaignDto } from '@/api/model'
import { CampaignHeader } from '@/components/campaign/CampaignHeader'
import { Container, Section } from '@/components/ui/Container'

// Cabecalho padrao das paginas internas: h1 (unico da pagina) e texto de apoio.
export function PageHeader({
  title,
  lead,
  campaign,
  children
}: {
  title: string
  lead?: string
  // Campanha ativa: troca o cabecalho padrao pelo da campanha.
  campaign?: PublicCampaignDto | null
  children?: ReactNode
}) {
  if (campaign) {
    return (
      <>
        <CampaignHeader
          campaign={campaign}
          fallbackTitle={title}
          fallbackLead={lead}
        />
        {children}
      </>
    )
  }
  return (
    <Section tone="soft" className="py-8 sm:py-12 lg:py-16">
      <Container className="flex flex-col gap-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">
          {title}
        </h1>
        {lead && <p className="max-w-prose text-lg">{lead}</p>}
        {children}
      </Container>
    </Section>
  )
}
