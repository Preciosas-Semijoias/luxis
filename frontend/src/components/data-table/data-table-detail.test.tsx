import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle
} from '@/components/ui/dialog'
import pt from '@/messages/pt.json'
import { DataTable } from './data-table'

vi.mock('@/components/layout/command-menu', () => ({
  OPEN_RECORD_EVENT: 'preciosas:open-record'
}))

type Row = { id: string; name: string }
const rows: Row[] = [
  { id: '1', name: 'Ana' },
  { id: '2', name: 'Bia' }
]

function setup({ dialogOpen = false } = {}) {
  const tree = (open: boolean) => (
    <NextIntlClientProvider locale="pt" messages={pt as never}>
      <TooltipProvider>
        <DataTable
          {...({
            exportFileName: 'teste',
            data: rows,
            columns: [{ accessorKey: 'name', header: 'Nome' }],
            getRowId: (row: Row) => row.id,
            detailLabel: (row: Row) => `Detalhe ${row.name}`,
            renderDetail: (row: Row) => (
              <div>
                <p>Resumo de {row.name}</p>
                <button type="button">Ação</button>
              </div>
            )
          } as unknown as React.ComponentProps<typeof DataTable>)}
        />
        <Dialog open={open}>
          <DialogContent>
            <DialogTitle>Editar</DialogTitle>
            <DialogDescription>por cima</DialogDescription>
          </DialogContent>
        </Dialog>
      </TooltipProvider>
    </NextIntlClientProvider>
  )
  const view = render(tree(dialogOpen))
  return { openDialog: () => view.rerender(tree(true)) }
}

const openAna = async () => {
  act(() => {
    window.dispatchEvent(
      new CustomEvent('preciosas:open-record', { detail: { id: '1' } })
    )
  })
  return screen.findByRole('dialog', { name: 'Detalhe Ana' })
}

describe('painel de detalhe no computador', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    // jsdom não implementa a rolagem.
    Element.prototype.scrollIntoView = vi.fn()
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('min-width'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {}
    }))
  })

  it('abre por cima da página, não dentro da área da tabela', async () => {
    setup()
    const panel = await openAna()
    expect(panel).toHaveAttribute('data-slot', 'sheet-content')
    expect(panel).toHaveTextContent('Resumo de Ana')
  })

  it('J e K trocam de registro com o foco dentro do painel', async () => {
    setup()
    await openAna()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ação' }), {
      key: 'j'
    })
    expect(await screen.findByText('Resumo de Bia')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowUp' })
    expect(await screen.findByText('Resumo de Ana')).toBeInTheDocument()
  })

  it('Esc fecha o painel', async () => {
    setup()
    const panel = await openAna()
    fireEvent.keyDown(panel, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('Esc numa janela por cima fecha só ela, não o detalhe', async () => {
    const { openDialog } = setup()
    await openAna()
    openDialog()
    fireEvent.keyDown(await screen.findByText('por cima'), { key: 'Escape' })
    expect(screen.getByText('Resumo de Ana')).toBeInTheDocument()
  })
})
