// Marcadores de informacao que SO a administracao ou o juridico (H4) podem fornecer.
// Nada aqui e inventado: cada texto legal usa estes marcadores no lugar do dado real.
// Cada marcador esta listado em site/PLACEHOLDERS.md (um teste confere).

export const DRAFT_NOTICE =
  'Rascunho — pendente de revisão por profissional habilitado (H4); não constitui aconselhamento jurídico'

export const PENDING = {
  razaoSocial: '[A PREENCHER: razão social do controlador]',
  cnpj: '[A PREENCHER: CNPJ]',
  endereco: '[A PREENCHER: endereço do controlador]',
  encarregado: '[A PREENCHER: nome do encarregado pelo tratamento de dados]',
  emailTitular: '[A PREENCHER: e-mail do canal do titular]',
  prazoResposta: '[A PREENCHER: prazo de resposta aos pedidos do titular]',
  prazoGuardaFiscal:
    '[A PREENCHER: prazo de guarda dos registros de venda, conforme a obrigação legal]',
  baseTransferencia:
    '[A PREENCHER: base legal da transferência internacional (art. 33 da LGPD)]',
  idadeMinima: '[A PREENCHER: idade mínima para criar conta]',
  vigencia: '[A PREENCHER: data de início da vigência]',
  foro: '[A PREENCHER: comarca do foro]'
} as const

export type PendingKey = keyof typeof PENDING

/** Todos os marcadores `[A PREENCHER: ...]` que aparecem em um texto. */
export function pendingMarkers(text: string): string[] {
  return text.match(/\[A PREENCHER:[^\]]*\]/g) ?? []
}
