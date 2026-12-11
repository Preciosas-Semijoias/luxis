import { Container, Section } from '@/components/ui/Container'

export default function Loading() {
  return (
    <Section>
      <Container>
        <p role="status" className="min-h-40 text-muted">
          Carregando...
        </p>
      </Container>
    </Section>
  )
}
