import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ShipmentPDF } from './shipment-pdf'

vi.mock('@react-pdf/renderer', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>
  return {
    Document: Box,
    Page: Box,
    View: Box,
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    StyleSheet: { create: (s: unknown) => s }
  }
})
afterEach(() => vi.unstubAllEnvs())

const product = (
  id: string,
  modelName: string,
  tag: string,
  price: string
) => ({
  id,
  modelId: modelName,
  modelName: { value: modelName },
  serialNumber: { value: `1226A-${tag}` },
  salePrice: { value: price }
})

it('traz revendedora, status, tags por modelo e o total', () => {
  vi.stubEnv('TZ', 'America/Sao_Paulo')
  render(
    <ShipmentPDF
      locale="pt"
      labels={
        {
          title: 'ROMANEIO',
          number: 'Nº',
          statusValue: 'Entregue',
          each: 'cada'
        } as never
      }
      shipment={
        {
          id: 'b06d45ba-1111',
          createdAt: '2026-11-21T12:00:00.000Z',
          resellerName: 'Marina Couto',
          status: 'DELIVERED',
          products: [
            product('1', 'Anel Lua', 'ANEI-LUA-001', '84.90'),
            product('2', 'Brinco Gota', 'BRIN-GOTA-001', '50.00'),
            product('3', 'Anel Lua', 'ANEI-LUA-002', '84.90')
          ]
        } as never
      }
    />
  )
  const all = document.body.textContent?.replace(/\s/g, ' ') ?? ''
  // "Preciosas Semijoias" e não "PRECIOSAS": é o texto que o rebrand do hml sabe trocar.
  expect(screen.getByText('Preciosas Semijoias')).toBeInTheDocument()
  expect(screen.getByText('Nº B06D45BA')).toBeInTheDocument()
  expect(screen.getByText('21 de novembro de 2026')).toBeInTheDocument()
  expect(screen.getByText('Marina Couto')).toBeInTheDocument()
  expect(screen.getByText('Entregue')).toBeInTheDocument()
  expect(screen.getByText('Anel Lua ×2')).toBeInTheDocument()
  expect(screen.getByText('ANEI-LUA-001, ANEI-LUA-002')).toBeInTheDocument()
  expect(all).toContain('R$ 84,90 cada')
  expect(all).toContain('R$ 219,80')
  expect(all).not.toContain('1226A')
})
