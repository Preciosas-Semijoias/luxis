// Itens da navegacao principal. `key` aponta para o namespace "Nav" das mensagens.
export const navItems = [
  { key: 'home', href: '/' },
  { key: 'catalog', href: '/catalogo' },
  { key: 'about', href: '/sobre' },
  { key: 'reseller', href: '/seja-revendedora' },
  { key: 'contact', href: '/contato' }
] as const

export const legalItems = [
  { key: 'privacy', href: '/politica-de-privacidade' },
  { key: 'terms', href: '/termos' }
] as const
