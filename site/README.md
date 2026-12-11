# site

Site institucional e catálogo público (Next 16, React 19, Tailwind 4, `next-intl` só `pt-BR`).

## Rodar no host

```bash
npm install                      # na raiz do monorepo
cp site/.env.example site/.env.local
npm --prefix site run dev        # http://localhost:3002
```

O site não está no `docker-compose.yml`; rode no host como acima. O backend de dev
(`http://localhost:3000`) precisa estar de pé para as chamadas de `/api/backend/*`.

## Proxy same-origin

`/api/backend/public/v1/*` repassa para `BACKEND_URL` (padrão `http://localhost:3000`).
Qualquer outro caminho devolve 404: o site nunca expõe o painel. Cookies do admin não são usados.

## Contas (cadastro, entrar, Minha conta)

Rotas: `/conta/criar` (3 passos), `/conta/entrar` (`?next=` só aceita caminho interno,
ver `src/lib/safe-next.ts`), `/conta/recuperar`, `/conta` (exige sessão). O botão
"Quero esta peça" da página da peça cria o pedido e mostra um link "Abrir o
WhatsApp" gerado a partir do `waUrl`: o toque da cliente abre o WhatsApp e registra
`wa-opened` (`window.open` depois de uma chamada assíncrona seria bloqueado pelo navegador).

Contrato do proxy `/api/backend/**` com as contas:

- repassa `Cookie` e o `Origin` **real** do navegador (nunca inventa um);
- reescreve o `Path` dos cookies do backend (`/public/v1/auth` vira
  `/api/backend/public/v1/auth`), remove `Domain` e mantém `HttpOnly`/`Secure`/`SameSite`;
- `auth`, `me` e `orders` respondem com `Cache-Control: no-store`.

**`CORS_ORIGINS` do backend precisa incluir a origem do site** (`http://localhost:3002` em
dev; o domínio público em produção), senão todo POST/PATCH/DELETE por cookie leva 403.
O `backend/.env.example` e o `docker-compose.yml` ainda listam só a porta 3001: ajuste o
`.env` local do backend (ou o compose) ao rodar o site em dev.

A página da peça continua estática (ISR): a sessão é consultada no navegador
(`GET /auth/session`), nunca por cookie no servidor. A única coisa guardada no navegador é a
dica `preciosas_sessao=1` (sem token nem dado pessoal), que decide se vale tentar renovar a sessão.

## Cliente da API

<!-- generate:api fica para a tarefa 1.5, quando o backend tiver a tag `public` no OpenAPI. -->

O script `generate:api` ainda não existe: a tarefa 1.5 cria a tag `public` no backend.
`site/src/api` é ignorado pelo Biome.

## Scripts

`dev` (`:3002`), `build`, `start`, `test` (Vitest), `check`/`format`/`lint` (Biome).
