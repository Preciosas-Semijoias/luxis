// Politica de privacidade: RASCUNHO pendente de revisao juridica (H4).
// Cada afirmacao tecnica foi conferida no codigo (ver docs/LGPD.md). O que a
// administracao precisa informar fica em marcadores [A PREENCHER: ...] (pending.ts).
// Trechos sobre o carrinho e o pedido (varios itens, preco gravado) descrevem o
// projeto 1 das campanhas; confirme que ele esta no ar antes de publicar.

import { DRAFT_NOTICE, PENDING } from './pending'

export type LegalSection = {
  readonly title: string
  readonly body: readonly string[]
}

export const privacySections: readonly LegalSection[] = [
  {
    title: 'Sobre este rascunho',
    body: [
      `${DRAFT_NOTICE}.`,
      `Versão do texto: 2026-12-rascunho. Vigência: ${PENDING.vigencia}.`
    ]
  },
  {
    title: 'Quem somos',
    body: [
      'Esta política explica como a loja de semijoias Preciosas Semijoias trata os seus dados pessoais, de acordo com a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).',
      `Controlador: ${PENDING.razaoSocial}, CNPJ ${PENDING.cnpj}, endereço ${PENDING.endereco}.`
    ]
  },
  {
    title: 'Que dados coletamos',
    body: [
      'Para navegar pelo catálogo você não precisa criar conta e não pedimos dados. Para pedir uma peça, você cria uma conta e informa:',
      'E-mail e senha (a senha fica guardada no serviço de contas da AWS, nunca em texto aberto); nome; telefone; CEP; CPF; e as suas escolhas sobre aceitar os termos e receber novidades, cada uma com a data em que foi feita.',
      'A partir do CEP calculamos uma localização aproximada (cerca de 1 km), só para encontrar a revendedora mais próxima. Não pedimos o seu endereço completo.',
      'Quando você fecha o carrinho, guardamos o pedido: um código, as peças e as quantidades, o preço de cada peça no momento em que você fechou o carrinho, a revendedora que recebeu o contato, o andamento e as datas. Se a revendedora confirmar o pedido, o sistema também registra a venda, com o que foi vendido e o que ficou de fora. O carrinho em si fica só no seu navegador até você fechá-lo. Os valores nunca vão na mensagem do WhatsApp: só o código do pedido.',
      'Favoritos: as peças que você marca com o coração ficam no seu navegador. Se você estiver logada, ficam também na sua conta, para aparecerem em outros aparelhos. Mesmo sem conta, o site conta quantas pessoas favoritaram cada peça, para sabermos quais mais agradam: para isso, o seu aparelho envia um código aleatório, sem nome, e-mail nem endereço IP, e a loja só vê números somados, nunca quem favoritou. Esses números são apagados após 12 meses sem atividade, e ao entrar na conta as peças passam para a sua lista: as marcações anônimas somem do servidor e a lista guardada no navegador é esvaziada. O código aleatório do aparelho (preciosas.visitorId) continua no navegador até você limpar os dados do site.',
      'Também ficam registros técnicos do funcionamento do site (como endereço IP e tipo de navegador), usados para segurança e para achar erros. Eles são apagados em até 30 dias.'
    ]
  },
  {
    title: 'Para que usamos e em que base legal',
    body: [
      'Criar e manter a sua conta, e ligar você à revendedora que atende o seu pedido (nome, telefone, e-mail, CEP): para executar o serviço que você pediu, ou procedimentos preliminares a ele.',
      'CPF: para identificar você com segurança, evitar cadastros duplicados e reconhecer um cadastro antigo seu feito por uma revendedora. O CPF é guardado cifrado e nunca aparece inteiro para revendedoras nem para a equipe.',
      'Registros técnicos: para a segurança do site e o cumprimento de obrigações legais, quando houver.',
      'Receber novidades e ofertas por e-mail: só se você marcar essa opção, que é opcional e vem desmarcada. A base é o seu consentimento, que você pode retirar a qualquer momento.',
      `Manter registros de vendas já feitas: para cumprir obrigação legal e exercer direitos. ${PENDING.prazoGuardaFiscal}.`
    ]
  },
  {
    title: 'Com quem compartilhamos',
    body: [
      'Revendedora que recebe o seu pedido: vê o seu nome e o seu telefone, para falar com você pelo WhatsApp. Ela não recebe o seu CPF, o seu e-mail nem o seu CEP.',
      'A equipe da marca que administra o sistema: vê os dados do seu cadastro; o CPF aparece só com a máscara (***.***.***-NN).',
      'Prestadores que processam dados em nome da marca: Amazon Web Services (contas, envio de e-mails, cifra do CPF, localização por CEP e hospedagem, na região de Ohio, EUA) e ViaCEP (consulta do CEP, que é enviado a esse serviço sem o seu nome).',
      `Por isso os seus dados podem ser tratados fora do Brasil. Base legal dessa transferência: ${PENDING.baseTransferencia}.`,
      'Ao abrir o WhatsApp, a conversa segue as regras do próprio WhatsApp. Não vendemos os seus dados.'
    ]
  },
  {
    title: 'Cookies',
    body: [
      'Usamos só dois cookies, ambos necessários para você ficar conectada: um de sessão (preciosas_session) e um de renovação da sessão (preciosas_refresh, válido por até 30 dias). Eles não podem ser lidos por scripts da página e só são enviados em conexão segura.',
      'Não usamos cookies de publicidade nem de análise de audiência.'
    ]
  },
  {
    title: 'Por quanto tempo guardamos',
    body: [
      'Contas criadas e não confirmadas por e-mail: apagadas depois de 7 dias.',
      'Conta confirmada: enquanto ela existir. Se você a excluir, os seus dados pessoais são apagados.',
      'Pedidos (com os itens): marcados como expirados se ficarem 14 dias sem andamento e apagados depois de 24 meses. Se a venda foi registrada, o registro financeiro dela segue a regra abaixo.',
      'Registros técnicos: até 30 dias. Cópias de segurança do banco: até 7 dias, por isso um dado apagado pode demorar até 7 dias para sair delas.',
      'Se você já comprou de uma revendedora, o registro financeiro da venda é mantido, mas sem nada que identifique você: o seu nome vira "Cliente removida" e os demais dados são apagados.'
    ]
  },
  {
    title: 'Os seus direitos e como exercê-los',
    body: [
      'Pela LGPD você pode pedir: confirmação de que tratamos dados seus; acesso; correção; eliminação; informação sobre com quem compartilhamos; e retirar o consentimento.',
      'Na área da cliente do site você pode: ver e corrigir nome, telefone e CEP; baixar uma cópia dos seus dados (inclui o CPF, só para você); desmarcar o recebimento de novidades; e excluir a conta.',
      'Excluir a conta é definitivo: você perde o acesso e os dados pessoais são apagados ou anonimizados, como descrito acima.',
      'Para trocar o CPF cadastrado ou para qualquer pedido que a área da cliente não permita, fale com o canal abaixo.',
      `Respondemos em ${PENDING.prazoResposta}.`
    ]
  },
  {
    title: 'Como protegemos os seus dados',
    body: [
      'Conexão segura (HTTPS); CPF cifrado e com índice de busca que não revela o número; sessão em cookie protegido; limite de tentativas em cadastro e entrada; registros do sistema sem CPF, e-mail, telefone, senha ou código de confirmação.',
      'Nenhum sistema é totalmente imune a falhas. Se houver um incidente que possa causar dano relevante, avisaremos você e a Autoridade Nacional de Proteção de Dados, como a lei exige.'
    ]
  },
  {
    title: 'Crianças e adolescentes',
    body: [
      `O cadastro é destinado a maiores de ${PENDING.idadeMinima}. Se soubermos que uma conta é de pessoa abaixo dessa idade, ela será excluída.`
    ]
  },
  {
    title: 'Mudanças nesta política',
    body: [
      'Quando mudarmos esta política, a nova versão aparece aqui com a nova data. Se a mudança alterar o uso dos seus dados de forma relevante, avisaremos você.'
    ]
  },
  {
    title: 'Encarregado e canal do titular',
    body: [
      `Encarregado pelo tratamento de dados: ${PENDING.encarregado}.`,
      `Contato: ${PENDING.emailTitular}.`
    ]
  }
]
