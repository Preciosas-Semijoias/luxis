// Termos de uso: RASCUNHO pendente de revisao juridica (H4). Ver docs/LGPD.md.
// O site NAO vende: apenas apresenta o catalogo e conecta a cliente a uma revendedora.

import { DRAFT_NOTICE, PENDING } from './pending'
import type { LegalSection } from './privacy'

export const termsSections: readonly LegalSection[] = [
  {
    title: 'Sobre este rascunho',
    body: [
      `${DRAFT_NOTICE}.`,
      `Versão do texto: 2026-12-rascunho. Vigência: ${PENDING.vigencia}.`
    ]
  },
  {
    title: 'O que é este site',
    body: [
      'Este site apresenta o catálogo de semijoias da marca Preciosas Semijoias e ajuda você a falar com uma revendedora.',
      `Responsável: ${PENDING.razaoSocial}, CNPJ ${PENDING.cnpj}.`,
      'O site não vende nem cobra: não há carrinho, pagamento nem entrega por aqui.'
    ]
  },
  {
    title: 'Conta e cadastro',
    body: [
      `Para pedir uma peça é preciso criar uma conta, com e-mail confirmado, nome, telefone, CEP e CPF. O cadastro é para maiores de ${PENDING.idadeMinima}.`,
      'Informe dados verdadeiros e mantenha a sua senha em segredo. Você é responsável pelo que for feito com a sua conta.',
      'Cada CPF pode ter uma conta. Contas não confirmadas por e-mail em 7 dias são apagadas.'
    ]
  },
  {
    title: 'Como funciona o pedido de contato',
    body: [
      'Você monta o carrinho com uma ou mais peças. Ao fechá-lo, o site cria um pedido com um código, escolhe uma revendedora e abre o WhatsApp com uma mensagem pronta que leva só o código do pedido, sem valores.',
      'A escolha considera a revendedora mais próxima do seu CEP que tenha a peça e aceite receber contatos. Se não houver, o contato vai para a administração da marca.',
      'A revendedora recebe o seu nome e telefone e confere quais peças tem. O preço do pedido é o que o site mostrava quando você fechou o carrinho e é recalculado na confirmação. Em promoção, o preço promocional vale pelo prazo anunciado; se a data acabar antes da confirmação, o pedido mantém o preço promocional, mas, se o limite de peças da promoção se esgotar antes, vale o preço normal da peça. Cupons e descontos do carrinho valem pelas condições mostradas no carrinho (peças, valor mínimo, prazo e limite de usos) e são recalculados na confirmação, só com as peças que saírem; se a regra tiver acabado ou o limite de usos esgotado antes, o desconto não é aplicado. A combinação de pagamento, entrega e troca é feita diretamente com ela, pelo WhatsApp.',
      'Fotos, preços e disponibilidade do catálogo são informativos e podem mudar sem aviso. Um pedido de contato não garante a venda nem reserva a peça.'
    ]
  },
  {
    title: 'Responsabilidades',
    body: [
      'Nos esforçamos para manter o site no ar e o catálogo correto, mas não garantimos funcionamento sem interrupções nem ausência de erros.',
      'A venda é feita pela revendedora. O que for combinado com ela, inclusive condições de pagamento e entrega, é responsabilidade das partes envolvidas, sem prejuízo dos direitos do consumidor.',
      'Não use o site para fraude, para tentar acessar dados de outras pessoas, nem para sobrecarregá-lo.'
    ]
  },
  {
    title: 'Propriedade intelectual',
    body: [
      'A marca, as fotos, os textos e o layout pertencem à marca ou a quem autorizou o uso. Não é permitido copiar, reproduzir ou usar sem autorização.'
    ]
  },
  {
    title: 'Encerrar a conta',
    body: [
      'Você pode excluir a sua conta quando quiser, na área da cliente. Os dados são tratados como descrito na Política de privacidade.',
      'Podemos suspender ou encerrar contas usadas de forma contrária a estes termos, como em caso de fraude ou dados falsos.',
      'Você também pode retirar a qualquer momento o consentimento para receber novidades, sem perder a conta.'
    ]
  },
  {
    title: 'Mudanças nos termos',
    body: [
      'Quando os termos mudarem, a nova versão aparece aqui com a nova data. Se a mudança for relevante, pediremos que você aceite de novo.'
    ]
  },
  {
    title: 'Lei e foro',
    body: [
      `Estes termos seguem a lei brasileira. Fica eleito o foro da comarca de ${PENDING.foro}, ressalvado o direito do consumidor de ajuizar ação no foro do seu domicílio.`
    ]
  }
]
