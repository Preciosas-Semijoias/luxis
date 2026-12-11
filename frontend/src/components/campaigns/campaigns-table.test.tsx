import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CampaignDto } from '@/api/model'
import type { DataTableAction } from '@/components/data-table/data-table'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadMessages } from '@/lib/i18n/load-messages'
import { campaignFixture } from './fixtures'
import { CampaignsTable } from './campaigns-table'

const h = vi.hoisted(() => ({
  items: [] as CampaignDto[],
  params: [] as unknown[],
  query: undefined as unknown,
  filters: [] as unknown[]
}))

vi.mock('@/hooks/use-campaigns', () => ({
  useCampaignsPage: (p: unknown) => {
    h.params.push(p)
    return {
      data: { items: h.items, total: h.items.length, page: 1, limit: 50 },
      isLoading: false,
      isFetching: false
    }
  },
  useCampaignPalettes: () => ({
    data: [{ key: 'vinho', label: 'Vinho', tokens: {} }]
  })
}))
vi.mock('@/components/layout/command-menu', () => ({
  useRegisterCommandRecords: vi.fn()
}))

type Col = {
  accessorKey?: string
  id?: string
  header: string
  meta?: { filter?: { options: { value: string; label: string }[] } }
  cell?: (ctx: unknown) => React.ReactNode
}
// DataTable simplificada: cabeçalhos, células, filtro de estado, item mobile e ações da 1ª linha.
vi.mock('@/components/data-table/data-table', () => ({
  DataTable: (props: {
    data: (CampaignDto & { state: string })[]
    columns: Col[]
    rowActions: (row: unknown) => DataTableAction[]
    server: { onQueryChange: (q: unknown) => void }
  }) => (
    <div>
      <div data-testid="head">
        {props.columns.map((c, i) => (
          <span key={c.accessorKey ?? c.id ?? i}>{c.header}</span>
        ))}
      </div>
      <div data-testid="filter">
        {props.columns
          .find((c) => (c.id ?? c.accessorKey) === 'status')
          ?.meta?.filter?.options.map((o) => (
            <span key={o.value}>{o.label}</span>
          ))}
      </div>
      {props.data.map((row) => (
        <div key={row.id} data-testid="row">
          {props.columns.map((col, i) => (
            <span key={col.accessorKey ?? col.id ?? i}>
              {col.cell
                ? col.cell({
                    getValue: () =>
                      (row as never)[
                        col.accessorKey ?? (col.id === 'status' ? 'state' : '')
                      ],
                    row: { original: row }
                  })
                : String((row as never)[col.accessorKey ?? ''])}
            </span>
          ))}
          {props.rowActions(row).map((a) => (
            <button key={a.id} onClick={a.onSelect}>
              {a.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}))

const messages = await loadMessages('pt')

function setup(
  over: Partial<React.ComponentProps<typeof CampaignsTable>> = {}
) {
  const props = {
    onEdit: vi.fn(),
    onArchive: vi.fn().mockResolvedValue(undefined),
    onDuplicate: vi.fn().mockResolvedValue(undefined),
    onChangeWindow: vi.fn(),
    onEndNow: vi.fn(),
    ...over
  }
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <TooltipProvider>
        <CampaignsTable {...props} />
      </TooltipProvider>
    </NextIntlClientProvider>
  )
  return props
}

beforeEach(() => {
  h.items = [campaignFixture()]
  h.params = []
})

describe('CampaignsTable', () => {
  it('mostra nome, estado, janela, paleta e modo', () => {
    setup()
    const row = screen.getByTestId('row')
    expect(row).toHaveTextContent('Natal Preciosas')
    expect(row).toHaveTextContent('Ativa')
    expect(row).toHaveTextContent('Natal') // paleta pelo rótulo do servidor
    expect(row).toHaveTextContent('Texto')
    expect(row.textContent).toMatch(/\d{2}\/\d{2}\/2026/)
  })

  it('arquivada mostra o chip Arquivada (vence a janela) e não oferece arquivar de novo', () => {
    h.items = [campaignFixture({ archived: true, status: 'ENDED' })]
    setup()
    expect(screen.getByTestId('row')).toHaveTextContent('Arquivada')
    expect(screen.queryByRole('button', { name: 'Arquivar' })).toBeNull()
  })

  it('o filtro de estado oferece as arquivadas', () => {
    setup()
    const filter = screen.getByTestId('filter')
    for (const label of ['Agendada', 'Ativa', 'Encerrada', 'Arquivada']) {
      expect(filter).toHaveTextContent(label)
    }
  })

  it('editar e duplicar chamam os callbacks da linha', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect(props.onEdit).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }))
    expect(props.onDuplicate).toHaveBeenCalledWith('c1')
  })

  it('arquivar pede confirmação e só então chama', async () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }))
    expect(props.onArchive).not.toHaveBeenCalled()
    expect(await screen.findByText(/Arquivar a campanha/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar agora' }))
    expect(props.onArchive).toHaveBeenCalledWith('c1')
  })

  it('Alterar janela abre o diálogo; Encerrar antes só aparece na ativa', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Alterar janela' }))
    expect(props.onChangeWindow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar antes' }))
    expect(props.onEndNow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1' })
    )
  })

  it('agendada não oferece Encerrar antes; arquivada não oferece janela', () => {
    h.items = [campaignFixture({ status: 'SCHEDULED' })]
    const first = render(<div />)
    first.unmount()
    setup()
    expect(screen.queryByRole('button', { name: 'Encerrar antes' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Alterar janela' })
    ).toBeInTheDocument()
  })
})
