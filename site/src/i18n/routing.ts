import { defineRouting } from 'next-intl/routing'

// Só pt-BR por ora; para adicionar `en`, inclua o locale aqui e crie
// src/messages/en.json. URLs públicas ficam sem prefixo (`as-needed`).
export const routing = defineRouting({
  locales: ['pt-BR'],
  defaultLocale: 'pt-BR',
  localePrefix: 'as-needed'
})
