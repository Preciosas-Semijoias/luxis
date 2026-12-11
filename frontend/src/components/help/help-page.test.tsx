import {
  cleanup,
  fireEvent,
  render,
  screen,
  within
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'
import { loadMessages } from '@/lib/i18n/load-messages'
import { SUPPLIER_OVERDUE_DAYS } from '@/lib/quality'
import { HelpPage } from './help-page'

let role: 'ADMIN' | 'ASSISTANT' | 'RESELLER' = 'ADMIN'
vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { role } })
}))
vi.mock('@/components/onboarding/onboarding-provider', () => ({
  useOnboarding: () => ({ startOnboarding: vi.fn() })
}))

async function renderHelp(area: 'admin' | 'reseller') {
  const messages = await loadMessages('pt')
  return render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <HelpPage area={area} />
    </NextIntlClientProvider>
  )
}

/** Abre um "Como faço…" pelo título e devolve o texto dos passos. */
function openHowTo(title: string) {
  const trigger = screen.getByRole('button', { name: title })
  fireEvent.click(trigger)
  const panel = document.getElementById(
    trigger.getAttribute('aria-controls') ?? ''
  ) as HTMLElement
  return within(panel)
    .getAllByRole('listitem')
    .map((li) => li.textContent)
    .join(' | ')
}

beforeEach(() => {
  role = 'ADMIN'
})

describe('Ajuda da administradora: Catálogo do site', () => {
  it('tem o artigo com publicar, ordem, motivos, destaques, celular/computador e fotos', async () => {
    await renderHelp('admin')
    expect(screen.getByRole('link', { name: 'Catálogo do site' })).toBeTruthy()
    const heading = screen.getByRole('heading', { name: 'Catálogo do site' })
    expect(heading).toBeTruthy()
    for (const title of [
      'Modelos ou Catálogo: qual a diferença?',
      'Como publicar uma peça',
      'O que faz uma peça aparecer no site',
      'O que faz uma peça sumir do site',
      'Como a ordem funciona',
      'Destaques da página inicial',
      'Celular e computador',
      'Onde ficam as fotos'
    ]) {
      expect(screen.getByText(title), title).toBeTruthy()
    }
    // os motivos que a aba Fora do site usa
    const reasons = screen.getByText(/A aba Fora do site lista cada peça/)
    for (const reason of [
      'Não publicado',
      'Agendado',
      'Sem foto',
      'Sem peça disponível',
      'Categoria inativa',
      'Modelo arquivado'
    ]) {
      expect(reasons.textContent).toContain(reason)
    }
    expect(screen.getByText(/no máximo 4 peças/)).toBeTruthy()
  })

  it('a busca encontra o artigo', async () => {
    await renderHelp('admin')
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'fotos' }
    })
    expect(screen.getByText('Onde ficam as fotos')).toBeTruthy()
    expect(screen.queryByText('Como a ordem funciona')).toBeNull()
  })

  it('"Como faço" cobre ordem, destaques, motivos e preview', async () => {
    await renderHelp('admin')
    expect(openHowTo('Mudar a ordem ou os destaques do site')).toMatch(
      /Antes e Depois.*no máximo 4 destaques/
    )
    expect(openHowTo('Descobrir por que uma peça não aparece no site')).toMatch(
      /Fora do site.*motivo/
    )
    expect(
      openHowTo('Ver como o site fica no celular e no computador')
    ).toMatch(/Celular ou Computador.*só ilustrativo/)
  })

  it('FAQ responde por que a peça não aparece, o destaque que sobra e o destino do pedido', async () => {
    await renderHelp('admin')
    for (const q of [
      'Publiquei a peça, mas ela não aparece no site',
      'Uma peça sumiu do site depois de uma venda',
      'Tenho um destaque que não aparece na página inicial',
      'Para quem vai o pedido de uma cliente do site?'
    ]) {
      expect(screen.getByRole('button', { name: q }), q).toBeTruthy()
    }
  })
})

describe('Ajuda da Fase 2: pedidos, clientes e configurações do site', () => {
  it('Pedidos: atribuição, distância, conversão e andamento', async () => {
    await renderHelp('admin')
    const text = openHowTo('Acompanhar os pedidos de clientes do site')
    expect(text).toMatch(/conversão|viraram venda/)
    expect(text).toMatch(/Mais próxima, Rodízio ou Administração/)
    expect(text).toMatch(/distância/)
    expect(text).toMatch(/Contatado.*Confirmado ou Perdido/)
  })

  it('Pedidos: explica o status Expirado (14 dias sem andamento) no passo a passo e em Status', async () => {
    await renderHelp('admin')
    const text = openHowTo('Acompanhar os pedidos de clientes do site')
    expect(text).toMatch(/14 dias sem andamento passa sozinho para Expirado/)
    expect(text).toMatch(/Contatado não expira/)
    expect(screen.getByText('Pedido de cliente do site')).toBeInTheDocument()
    expect(
      screen.getByText(/mais de 14 dias e o sistema o marcou/)
    ).toBeTruthy()
  })

  it('Suporte não vê o grupo de status de Pedido de cliente; revendedora vê', async () => {
    role = 'ASSISTANT'
    await renderHelp('admin')
    expect(screen.queryByText('Pedido de cliente do site')).toBeNull()
    cleanup()
    role = 'RESELLER'
    await renderHelp('reseller')
    expect(screen.getByText('Pedido de cliente do site')).toBeInTheDocument()
    expect(openHowTo('Atender um pedido do site')).toMatch(/14 dias.*Expirado/)
  })

  it('Clientes: só leitura, CPF protegido e origem', async () => {
    await renderHelp('admin')
    const text = openHowTo('Ver as clientes cadastradas')
    expect(text).toMatch(/só para consulta/)
    expect(text).toMatch(/CPF/)
    expect(text).toMatch(/Origem/)
  })

  it('Configurações do site: WhatsApp, raio e faixa de empate', async () => {
    await renderHelp('admin')
    const text = openHowTo('Ajustar as configurações do site')
    expect(text).toMatch(/WhatsApp/)
    expect(text).toMatch(/Raio de atendimento/)
    expect(text).toMatch(/Faixa de empate/)
  })

  it('Suporte: vê Clientes (só leitura), mas não tem o artigo do Catálogo', async () => {
    role = 'ASSISTANT'
    await renderHelp('admin')
    expect(screen.queryByRole('link', { name: 'Catálogo do site' })).toBeNull()
    expect(screen.queryByText('Como a ordem funciona')).toBeNull()
    expect(openHowTo('Ver as clientes cadastradas')).toMatch(/só para consulta/)
  })

  it('Revendedora: opt-in, localização aproximada pelo CEP e Meus pedidos', async () => {
    role = 'RESELLER'
    await renderHelp('reseller')
    expect(screen.queryByRole('link', { name: 'Catálogo do site' })).toBeNull()
    const optIn = openHowTo('Receber contatos de clientes do site')
    expect(optIn).toMatch(/Contatos do site/)
    expect(optIn).toMatch(/localização aproximada.*CEP/)
    expect(optIn).toMatch(/endereço nunca é mostrado/)
    const handle = openHowTo('Atender um pedido do site')
    expect(handle).toMatch(/Meus pedidos/)
    expect(handle).toMatch(/carteira/)
    expect(
      screen.getByRole('button', {
        name: 'Ativei o recebimento, mas nenhum contato chegou'
      })
    ).toBeTruthy()
  })
})

describe('Ajuda do carrinho e pedido', () => {
  it('Administradora: atender, confirmar e por que o valor mudou', async () => {
    await renderHelp('admin')
    const attend = openHowTo('Atender um pedido do site')
    expect(attend).toMatch(/Tenho ou Não tenho/)
    expect(attend).toMatch(/romaneio curto/)
    expect(attend).toMatch(/nunca valores/)
    const confirm = openHowTo('Confirmar um pedido')
    expect(confirm).toMatch(/Retirar/)
    expect(confirm).toMatch(/Manter o preço do pedido.*motivo/)
    expect(confirm).toMatch(/comissão.*em aberto/)
    expect(
      screen.getByRole('button', { name: 'Por que o valor do pedido mudou?' })
    ).toBeTruthy()
    expect(screen.getByText('Carrinho e pedido')).toBeInTheDocument()
  })

  it('Revendedora: confirmar pedido e a mensagem do WhatsApp só com o código', async () => {
    role = 'RESELLER'
    await renderHelp('reseller')
    expect(openHowTo('Confirmar um pedido')).toMatch(/Só a administração/)
    expect(
      screen.getByRole('button', {
        name: 'O que vai na mensagem do WhatsApp da cliente?'
      })
    ).toBeTruthy()
  })
})

describe('Ajuda das promoções', () => {
  it('Administradora: criar, encerrar e duplicar, estados, consumo na confirmação e fallback', async () => {
    await renderHelp('admin')
    const create = openHowTo('Criar uma promoção')
    expect(create).toMatch(/Preço fixo.*Percentual/)
    expect(create).toMatch(/Limite de unidades/)
    const manage = openHowTo('Encerrar, duplicar ou editar uma promoção')
    expect(manage).toMatch(/Encerrar/)
    expect(manage).toMatch(/Duplicar/)
    expect(screen.getByText('Promoção')).toBeInTheDocument()
    for (const name of ['Agendada', 'Ativa', 'Encerrada', 'Esgotada']) {
      expect(screen.getAllByText(name).length, name).toBeGreaterThan(0)
    }
    expect(openHowTo('Confirmar um pedido')).toMatch(
      /gasta a promoção.*estendida.*volta ao preço atual/
    )
    expect(
      screen.getByRole('button', {
        name: 'O que acontece com a promoção quando o pedido é confirmado?'
      })
    ).toBeTruthy()
    expect(screen.getByText('Promoções na vitrine')).toBeInTheDocument()
  })

  it('Revendedora vê o preço promocional nos pedidos e não vê a página de promoções', async () => {
    role = 'RESELLER'
    await renderHelp('reseller')
    expect(openHowTo('Confirmar um pedido')).toMatch(/preço promocional/)
    expect(
      screen.getByRole('button', {
        name: 'Por que o pedido veio com preço promocional?'
      })
    ).toBeTruthy()
    expect(screen.queryByText('Criar uma promoção')).toBeNull()
  })
})

describe('Ajuda das regras de carrinho', () => {
  it('Administradora: criar, encerrar e duplicar, estados, confirmação e cupom', async () => {
    await renderHelp('admin')
    const create = openHowTo('Criar uma regra ou cupom')
    expect(create).toMatch(/Desconto no pedido.*Compre X leve Y.*Combo/)
    expect(create).toMatch(/Código do cupom/)
    expect(create).toMatch(/Soma com outras regras/)
    const manage = openHowTo('Encerrar, duplicar ou editar uma regra')
    expect(manage).toMatch(/Encerrar/)
    expect(manage).toMatch(/Duplicar/)
    expect(manage).toMatch(/Reservados/)
    expect(screen.getByText('Regra de carrinho')).toBeInTheDocument()
    expect(openHowTo('Confirmar um pedido')).toMatch(
      /Regras que deixaram de valer desde o pedido.*Manter o preço do pedido/
    )
    expect(
      screen.getByRole('button', {
        name: 'O que acontece com o cupom e as regras quando o pedido é confirmado?'
      })
    ).toBeTruthy()
    expect(
      screen.getByRole('button', {
        name: 'O que é primeira compra e por que o cupom da cliente não entrou?'
      })
    ).toBeTruthy()
  })

  it('Revendedora vê o desconto nos pedidos e não vê a criação de regras', async () => {
    role = 'RESELLER'
    await renderHelp('reseller')
    expect(openHowTo('Confirmar um pedido')).toMatch(/Regras com desconto/)
    expect(
      screen.getByRole('button', {
        name: 'Por que o pedido veio com desconto de cupom ou de regra?'
      })
    ).toBeTruthy()
    expect(screen.queryByText('Criar uma regra ou cupom')).toBeNull()
  })
})

describe('Ajuda da parte 2: qualidade e rebanho', () => {
  it('Administradora: reservar, remessa, conferir e desfechos com o custo de cada um', async () => {
    await renderHelp('admin')
    const reserve = openHowTo('Reservar uma peça com problema')
    expect(reserve).toMatch(/Registrar problema/)
    expect(reserve).toMatch(/sai do estoque vendável/)
    const dispatch = openHowTo('Enviar peças ao fornecedor (remessa)')
    expect(dispatch).toMatch(/um único fornecedor/)
    expect(dispatch).toMatch(/Marcar como enviada/)
    const resolve = openHowTo('Conferir o que voltou e fechar a remessa')
    expect(resolve).toMatch(/peça a peça/)
    expect(resolve).toMatch(/Rebanhada.*custo informado, padrão 0/)
    expect(resolve).toMatch(/Trocada.*custo 0/)
    expect(resolve).toMatch(
      /Reembolsada.*custo da peça menos o valor devolvido/
    )
    expect(resolve).toMatch(/Sem resolução.*custo da peça/)
    expect(resolve).toMatch(/30 dias/)
    expect(resolve).toMatch(/seguem no fornecedor/)
  })

  it('Suporte também vê os passos de qualidade', async () => {
    role = 'ASSISTANT'
    await renderHelp('admin')
    expect(openHowTo('Reservar uma peça com problema')).toMatch(
      /Registrar problema/
    )
    expect(openHowTo('Conferir o que voltou e fechar a remessa')).toMatch(
      /custo da peça menos o valor devolvido/
    )
  })

  it('Status: reservada, com o fornecedor, perdida, desfechos e custos', async () => {
    await renderHelp('admin')
    expect(
      screen.getByText('Qualidade (peça com problema e remessa)')
    ).toBeTruthy()
    for (const name of [
      'Reservada',
      'Com o fornecedor',
      'Perdida',
      'Rebanhada',
      'Trocada',
      'Reembolsada',
      'Sem resolução'
    ]) {
      expect(screen.getAllByText(name).length, name).toBeGreaterThan(0)
    }
    expect(screen.getByText('Reembolsada').closest('div')?.textContent).toMatch(
      /custo da peça menos o valor devolvido/
    )
  })

  it('FAQ: peça reservada sai do estoque vendável; o prazo de 30 dias está no passo a passo', async () => {
    await renderHelp('admin')
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Reservei uma peça e ela sumiu do estoque'
      })
    )
    expect(
      screen.getByText(/fica fora do estoque vendável/).textContent
    ).toMatch(/Perdida/)
    // O prazo vem da mesma constante que o backend e a tela de fornecedores.
    expect(openHowTo('Conferir o que voltou e fechar a remessa')).toContain(
      `${SUPPLIER_OVERDUE_DAYS} dias`
    )
  })

  it('Revendedora não vê nada de qualidade', async () => {
    role = 'RESELLER'
    await renderHelp('reseller')
    expect(
      screen.queryByText('Qualidade (peça com problema e remessa)')
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Reservar uma peça com problema' })
    ).toBeNull()
  })
})

describe('Ajuda: combinado e conferência (2b)', () => {
  it('Como faço…: combinar, conferir a chegada, ocorrência fora do combinado e comparar fornecedores', async () => {
    await renderHelp('admin')
    expect(openHowTo('Combinar peso, banho e metal com o fornecedor')).toMatch(
      /tolerância[\s\S]*5%/
    )
    expect(openHowTo('Conferir a chegada do lote (peso e laudo)')).toMatch(
      /Sem conferência/
    )
    expect(openHowTo('Abrir ocorrência de peça fora do combinado')).toMatch(
      /ignorada e listada com o motivo/
    )
    expect(openHowTo('Comparar fornecedores')).toMatch(
      /revendedoras não veem combinado/
    )
  })

  it('Status: combinado, laudo, tolerância, dentro, fora e sem conferência', async () => {
    await renderHelp('admin')
    expect(
      screen.getByText('Combinado e conferência (peso, banho e metal)')
    ).toBeTruthy()
    for (const name of [
      'Combinado',
      'Laudo',
      'Tolerância',
      'Dentro do combinado',
      'Fora do combinado',
      'Sem conferência'
    ]) {
      expect(screen.getAllByText(name).length, name).toBeGreaterThan(0)
    }
  })

  it('Revendedora não vê nada de combinado nem de conferência', async () => {
    role = 'RESELLER'
    await renderHelp('reseller')
    expect(
      screen.queryByText('Combinado e conferência (peso, banho e metal)')
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Comparar fornecedores' })
    ).toBeNull()
  })
})

describe('mensagens pt e en', () => {
  const shape = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(shape)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value).map(([k, v]) => [k, shape(v)])
          )
        : typeof value

  it.each(['Help', 'Onboarding', 'CatalogPage'] as const)(
    '%s tem a mesma estrutura nos dois idiomas',
    (namespace) => {
      expect(shape(en[namespace])).toEqual(shape(pt[namespace]))
    }
  )
})
