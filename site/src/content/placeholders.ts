// Textos e descricoes de imagem PROVISORIOS do site, num lugar so (portao H6).
// Cada chave abaixo esta listada em site/PLACEHOLDERS.md (um teste confere):
// ao receber o texto final das donas, troque aqui e atualize aquele arquivo.
//   - "rascunho": texto curto escrito no tom de brand.ts (voice), a revisar.
//   - "lorem": preenchimento sem sentido, a substituir por conteudo real.
// Rotulos de interface (botoes, titulos de secao) ficam em messages/pt-BR.json.

import { privacySections } from './legal/privacy'
import { termsSections } from './legal/terms'

export const LOREM_SHORT =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.'

export const LOREM_LONG =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.'

type Paragraphs = readonly string[]

export const placeholders = {
  home: {
    // rascunho
    heroTitle: 'Semijoias para o seu brilho de todo dia',
    // rascunho
    // `whatsapp` é o trecho que some no link da revendedora.
    heroText: {
      before:
        'Pulseiras, colares, anéis e brincos com acabamento cuidadoso. Escolha com calma',
      whatsapp: ' e fale com a gente pelo WhatsApp',
      after: '.'
    },
    // rascunho
    aboutSummary:
      'Somos uma marca de semijoias feita para acompanhar você em cada ocasião. Cada peça é escolhida pelo brilho e pelo acabamento.',
    // lorem (nome, cidade e foto das clientes ainda nao existem)
    testimonials: [
      { quote: LOREM_SHORT, author: 'Nome da cliente' },
      { quote: LOREM_SHORT, author: 'Nome da cliente' },
      { quote: LOREM_SHORT, author: 'Nome da cliente' }
    ],
    // rascunho
    resellerPitch:
      'Quer vender semijoias com o apoio da marca? Conheça como funciona e faça o seu cadastro.'
  },
  about: {
    // rascunho
    lead: 'Semijoias para acompanhar você em cada momento, com brilho e acabamento que duram.',
    // lorem: a historia real da marca (fundacao, quem somos) ainda nao foi enviada
    story: [LOREM_LONG, LOREM_LONG] as Paragraphs,
    // rascunho
    values: [
      {
        title: 'Brilho de verdade',
        text: 'Peças escolhidas pelo acabamento e pelo brilho.'
      },
      {
        title: 'Atendimento acolhedor',
        text: {
          before: 'Conversa tranquila',
          whatsapp: ' pelo WhatsApp',
          after: ', sem pressão.'
        }
      },
      {
        title: 'Para toda ocasião',
        text: 'Do dia a dia às datas especiais.'
      }
    ]
  },
  contact: {
    // rascunho
    lead: 'Quer conhecer as peças ou tirar uma dúvida? Escolha o canal que for melhor para você.',
    // lorem: horario e prazo de resposta reais ainda nao informados
    hours: LOREM_SHORT
  },
  reseller: {
    // rascunho
    lead: 'Venda semijoias com o apoio da marca e acompanhe tudo pelo painel das revendedoras.',
    // lorem: condicoes reais (comissao, pedido minimo, estoque) ainda nao informadas
    benefits: [
      { title: 'Beneficio um', text: LOREM_SHORT },
      { title: 'Beneficio dois', text: LOREM_SHORT },
      { title: 'Beneficio tres', text: LOREM_SHORT }
    ],
    // rascunho
    steps: [
      'Faça o seu cadastro.',
      'Aguarde a aprovação da equipe.',
      'Receba as peças e comece a vender.'
    ] as Paragraphs
  },
  // Rascunho juridico (H4): texto completo em content/legal/*, NAO revisado por
  // advogado(a) e com marcadores [A PREENCHER: ...] (content/legal/pending.ts).
  privacy: { sections: privacySections },
  terms: { sections: termsSections },
  // Descricoes (`alt`) das imagens provisorias (gradientes da paleta, sem foto de post: H6).
  images: {
    hero: 'Imagem ilustrativa em degradê turquesa e marfim, no lugar da foto de uma semijoia (provisória)',
    about:
      'Imagem ilustrativa em degradê turquesa e dourado, no lugar da foto da marca (provisória)',
    reseller:
      'Imagem ilustrativa em degradê marfim e turquesa, no lugar da foto de uma revendedora (provisória)',
    contact:
      'Imagem ilustrativa em degradê turquesa claro, no lugar da foto do atendimento (provisória)'
  }
} as const

// Arquivos de imagem provisoria (site/public/brand/placeholders).
export const placeholderImages = {
  hero: '/brand/placeholders/placeholder-01.webp',
  about: '/brand/placeholders/placeholder-02.webp',
  reseller: '/brand/placeholders/placeholder-03.webp',
  contact: '/brand/placeholders/placeholder-04.webp'
} as const

// Chaves de primeiro e segundo nivel que PLACEHOLDERS.md precisa listar.
export function placeholderKeys(): string[] {
  return Object.entries(placeholders).flatMap(([group, value]) =>
    Object.keys(value).map((key) => `${group}.${key}`)
  )
}
