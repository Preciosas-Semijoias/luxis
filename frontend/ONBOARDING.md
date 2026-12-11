# Tour de primeiro acesso e Ajuda

Documento de desenvolvimento. O conteúdo para quem usa o sistema (administradora, suporte e revendedoras) mora nas mensagens i18n, não aqui.

## O que existe

| Peça | Onde | Observação |
| --- | --- | --- |
| Tour por perfil | `src/components/onboarding/*` | 5 passos para `ADMIN`, `ASSISTANT` (Suporte) e `RESELLER` |
| Página de Ajuda | `src/components/help/help-page.tsx` | rotas `/home/help` e `/my-space/help` (não há pathnames localizados no projeto) |
| Botão "Como funciona?" | `src/components/business-rules/business-rules-help.tsx` | abre as regras do assunto da tela e linka para a seção da Ajuda |
| "Primeiros passos" | `src/components/dashboard/getting-started-card.tsx` | checklist da administradora no Painel, derivado das listas já carregadas |
| Permissões no front | `src/lib/permissions.ts` | `can(role, action, subject)` espelha `backend/.../casl/rules/*.rules.ts` |

## Tour

- O papel vem de `useAuthStore`. `OnboardingProvider` guarda a conclusão em `localStorage` com chave por perfil: `preciosas-onboarding-complete:<ADMIN|ASSISTANT|RESELLER>`.
- Só **Concluir** e **Pular tour** marcam como concluído. Clique fora, Esc e o X do dialog estão desligados de propósito.
- O modal cabe em 360 px (`max-h` em `dvh`, rolagem interna, rodapé fixo).
- Para rever: botão "Rever o tour" na Ajuda ou em Configurações, Aparência (`startOnboarding()` apaga a chave do perfil).
- Para mudar um passo, edite `Onboarding.<admin|assistant|reseller>.steps` nas mensagens (`title`, `description`, e `action`/`href` opcionais; só passos cujo `href` aponta para a Ajuda mostram o botão de ação).

## Ajuda

Seções e âncoras: `#how-it-works` (fluxo), `#how-to` (acordeões), `#statuses` (com `#status-piece|sale|shipment|return|transfer`) e `#faq`. O conteúdo vem de `Help.*` (arrays lidos com `t.raw`), por perfil (`admin`, `assistant`, `reseller`). Busca simples por texto filtra todas as seções.

Ao criar uma tela nova com `BusinessRulesHelp`, adicione o tópico em `BusinessRules.topics.<topico>` (com `anchor`) em pt e en.

## Mensagens

Todos os textos (ajuda, tour, regras, empty states, confirmações) ficam em `src/messages/{pt,en}.json`; pt e en devem ter exatamente as mesmas chaves.

## Vocabulário (pt)

Lote (não "lote de fornecimento"), Romaneio (sempre explicado: envio de peças para a revendedora), Transferência, Revendedora(s), Estoque, Painel, Suporte (papel `ASSISTANT`). Status de devolução e transferência no feminino (Aprovada, Devolvida, Finalizada, Cancelada).
