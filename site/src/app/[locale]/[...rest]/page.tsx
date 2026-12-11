import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

// Rota "pega tudo": qualquer endereco desconhecido cai no 404 do layout
// (not-found.tsx), com cabecalho e rodape. Rotas reais tem prioridade.
export const metadata: Metadata = { robots: { index: false } }

export default function CatchAllPage() {
  notFound()
}
