// Textos de consentimento da criacao de conta (RASCUNHO, pendente de revisao
// juridica H4). A tarefa 2.9 usa estes objetos no formulario de cadastro.
//
// Regras: o aceite dos termos/politica e OBRIGATORIO para criar o perfil e vem
// desmarcado; o de novidades e OPCIONAL e tambem vem desmarcado. Marcar e
// sempre ato da cliente (nada vem pre-marcado).
//
// A versao identifica o texto exibido no momento do aceite. O formulario a envia
// em `consentVersion` (`PATCH /me`) junto do `acceptTerms` e o backend a grava em
// `customers.terms_version`. Ao mudar o texto, mude tambem a versao.

export const CONSENT_VERSION = '2026-12-rascunho'

export type ConsentLink = { readonly text: string; readonly href: string }

export type ConsentText = {
  /** Campo correspondente em `PATCH /me`. */
  readonly field: 'acceptTerms' | 'marketingConsent'
  readonly version: typeof CONSENT_VERSION
  readonly required: boolean
  /** Sempre falso: nada vem pre-marcado. */
  readonly defaultChecked: false
  /** Texto do rotulo; `{chave}` e substituido pelo link de mesmo nome. */
  readonly label: string
  readonly links: Readonly<Record<string, ConsentLink>>
  /** Apoio curto abaixo do campo. */
  readonly help: string
  /** Mensagem de erro quando o campo obrigatorio nao esta marcado. */
  readonly requiredError?: string
}

export const consentTexts = {
  terms: {
    field: 'acceptTerms',
    version: CONSENT_VERSION,
    required: true,
    defaultChecked: false,
    label: 'Li e aceito os {termos} e a {politica}.',
    links: {
      termos: { text: 'Termos de uso', href: '/termos' },
      politica: {
        text: 'Política de privacidade',
        href: '/politica-de-privacidade'
      }
    },
    help: 'Sem este aceite não é possível criar a conta.',
    requiredError: 'Para criar a conta, aceite os termos e a política.'
  },
  marketing: {
    field: 'marketingConsent',
    version: CONSENT_VERSION,
    required: false,
    defaultChecked: false,
    label: 'Quero receber novidades e ofertas da marca por e-mail. (opcional)',
    links: {},
    help: 'Você pode mudar de ideia quando quiser, no seu perfil, sem prejuízo para a sua conta.'
  }
} as const satisfies Record<string, ConsentText>

/** Rotulo em texto puro: `{chave}` vira o texto do link correspondente. */
export function consentPlainLabel(item: ConsentText): string {
  return item.label.replace(
    /\{(\w+)\}/g,
    (_, key: string) => item.links[key]?.text ?? ''
  )
}
