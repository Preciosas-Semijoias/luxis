// Identidade da marca. Origem dos dados e o que e proposta: ver site/BRAND.md.
export const brand = {
  name: 'Preciosas Semijoias',
  instagramHandle: 'preciosastt_semijoias',
  instagramUrl: 'https://www.instagram.com/preciosastt_semijoias/',
  handle: '@preciosastt_semijoias',
  // Bio publica nao disponivel sem login (BRAND-PENDING.md): descricao do og:title do perfil.
  bio: 'Semijoias e acessórios: pulseiras, colares, anéis e brincos.',
  links: {
    instagram: 'https://www.instagram.com/preciosastt_semijoias/'
    // O WhatsApp vem do backend (site settings), nunca daqui.
  },
  // Proposta: derivada da cor do logo (turquesa, #96c8c6 media dos pixels coloridos do avatar)
  // com marfim, champagne e dourado de joalheria. Razoes de contraste (WCAG) verificadas:
  //   text/background 14.63 | branco/primary 5.54 | primary/background 5.15 | text/secondary 12.26
  //   text/accent 5.01 (accent sobre background = 2.92: so decorativo, nunca texto)
  palette: {
    primary: '#3c7170',
    secondary: '#cfe8e7',
    accent: '#b8893b',
    background: '#faf6f0',
    text: '#2b2118'
  },
  // Proposta (nao ha tipografia publica a extrair): carregar via next/font/google.
  typography: {
    heading: 'Cormorant Garamond',
    body: 'Inter'
  },
  // Proposta neutra-elegante (sem legendas publicas acessiveis para inferir o tom).
  voice: [
    'Elegante e acolhedora, sem formalidade excessiva.',
    'Frases curtas, em português do Brasil, tratando a cliente por "você".',
    'Destaca o brilho, o acabamento e a ocasião de uso, sem exageros.',
    'Convida a conversar pelo WhatsApp em vez de pressionar a compra.'
  ]
} as const
