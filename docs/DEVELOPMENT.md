# Desenvolvimento local

## Jeito rápido: tudo no Docker

Com o Docker Desktop aberto, na raiz do projeto:

```bash
npm run dev:setup   # primeira vez: sobe tudo e cria o cenário de teste (~3 min)
npm run dev:up      # nas próximas vezes (os dados ficam guardados)
npm run dev:repair  # reinstala o node_modules do container (se um npm ci foi interrompido)
npm run dev:reset   # apaga os dados e recria o cenário de teste
npm run dev:logs    # acompanha backend, admin, site e serviços simulados
npm run dev:down    # desliga tudo
```

| O quê | Onde |
| --- | --- |
| App (admin) | http://localhost:3001 |
| Site (institucional e catálogo) | http://localhost:3002 |
| API e Swagger | http://localhost:3000/api/docs |
| Serviços simulados: imagens enviadas e e-mails (com links clicáveis) | http://localhost:4010 |
| Caixa de e-mails (Mailpit) | http://localhost:8025 |
| Postgres | `localhost:5433`, usuário e senha `postgres`, banco `preciosas` |

Não precisa de conta na AWS (S3/CloudFront) nem no MailerSend: os dois são simulados em `dev/mock-services/server.mjs`.

- **Upload de foto de modelo:** o admin pede uma URL pré-assinada ao backend e envia o arquivo direto ao S3 simulado (`:4010/media`), que também serve a imagem (`MEDIA_PUBLIC_BASE_URL`). Sem credencial real. Toda foto aparece em 3:4; o ponto de foco escolhido no admin define o recorte.
- **E-mail:** quando a administradora aprova ou nega um pedido de nova senha (Usuárias → "Esqueci a senha"), a pessoa recebe um e-mail. Em dev ele cai no Mailpit e no painel em `:4010`, com o link clicável. O botão "Copiar link" continua existindo para quando o e-mail não chegar.
- **Imagens do seed:** são placeholders gerados na hora.

### Contas de teste

O cenário (`npm run dev:reset`) cria tudo pelos casos de uso reais, então respeita as mesmas regras de produção. Senha de todas: `Preciosas@2026dev`.

| Perfil | E-mail |
| --- | --- |
| Administradora | admin@preciosas.dev |
| Suporte | suporte@preciosas.dev |
| Revendedoras | marina@preciosas.dev, renata@preciosas.dev, julia@preciosas.dev |

Também cria um cadastro pendente (camila@), uma revendedora inativa (patricia@), pedidos de "esqueci a senha" e peças, romaneios, vendas, devoluções e transferências em todos os status.

### Painel de desenvolvimento

No canto inferior esquerdo do app há um botão com uma chave inglesa. Ele só existe fora de produção e não entra no build. Pelo painel dá para:

- **entrar como** qualquer perfil com um toque;
- **simular servidor dormindo:** a próxima chamada demora 25 s, como o Render gratuito acordando, para ver o aviso "servidor acordando";
- **rever o tour** de primeiro acesso;
- **abrir** o painel de serviços simulados e o Mailpit.

Para imitar uma rede lenta em todas as chamadas: `DEV_API_LATENCY_MS=800 npm run dev:up`.

### Testar no celular

Com o celular no mesmo Wi-Fi do computador:

```bash
PRECIOSAS_DEV_HOST=192.168.0.10 npm run dev:up   # use o IP do computador (o dev:up mostra qual é)
```

e abra `http://192.168.0.10:3001` no telefone. As imagens e os links de e-mail já saem com esse endereço.

### Verificação mobile automática

```bash
npm run dev:mobile-check
```

Abre as telas principais da revendedora e da administradora em 390 px e aponta:

- rolagem lateral;
- botões com menos de 40 px;
- campos que fazem o iPhone dar zoom;
- erros no console.

As capturas ficam em `dev/.mobile-report/`. Precisa do Google Chrome instalado; outro caminho vai em `CHROME_PATH`.

### Só a infraestrutura no Docker

Se preferir rodar backend e frontend direto no computador (hot reload mais rápido):

```bash
npm run dev:infra   # Postgres, serviços simulados e Mailpit
npm start           # backend + frontend no host
```

Use os valores de `backend/.env.example` (já apontam para os serviços simulados) em `backend/.env.development`.

### Sem backend nenhum

`npm --prefix frontend run dev:mock` roda só o frontend, com uma API falsa no navegador (MSW, ver `frontend/MOCK_API.md`). Serve para ajustar telas, mas **não aplica as regras de negócio do backend**. Para testar fluxos, use o Docker.

## Requisitos

- Node.js `26.8.2`, gerenciado por nvm.
- npm `11+`.
- Docker Desktop com Docker Compose.
- AWS (S3/CloudFront, ver `infra/`) e MailerSend só para produção (em dev são simuladas).

O projeto declara a versao do Node em `.nvmrc` e no campo `engines` do `package.json`.

## Instalacao

```bash
nvm install
nvm use
npm ci
```

Crie os arquivos de ambiente a partir dos exemplos:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Preencha os valores de JWT, banco, CORS, mídia (`MEDIA_*`) e MailerSend. Nao versione arquivos `.env`.

## Banco local

Suba PostgreSQL e pgAdmin:

```bash
npm run db:up
```

O PostgreSQL fica exposto em `localhost:5433` por padrao, enquanto o container usa a porta `5432`. O pgAdmin fica em `http://localhost:5050`.

Para derrubar os containers:

```bash
npm run db:down
```

Para apagar o volume e recriar o banco:

```bash
npm run db:reset
```

Ajuste `DB_PORT=5433` no backend quando usar a porta publicada pelo Docker Compose.

## Inicializacao

Execute as migracoes e crie o cenario de teste:

```bash
npm --prefix backend run migration:run
npm --prefix backend run seed:dev
```

Inicie backend e frontend juntos:

```bash
npm start
```

URLs locais:

- Frontend: `http://localhost:3001`
- Backend: `http://localhost:3000`
- Swagger: `http://localhost:3000/api/docs`
- Healthcheck: `http://localhost:3000/health`

Para iniciar individualmente:

```bash
npm --prefix backend run start:dev
npm --prefix frontend run dev
```

## Scripts de qualidade

Na raiz:

```bash
npm run check   # Biome: formatacao e lint
npm run lint    # Biome lint
npm run format  # Biome format --write
```

O frontend usa Vitest e o backend usa Jest com SWC:

```bash
npm --prefix frontend run test
npm --prefix backend run test -- --runInBand
```

Builds de producao:

```bash
npm run build --workspace backend
npm run build --workspace frontend
```

## Banco e migracoes

Scripts do backend:

- `migration:generate -- <nome>` cria uma migracao TypeORM.
- `migration:run` executa migracoes pendentes.
- `migration:revert` reverte a ultima migracao.
- `serials:renumber` reescreve o numero de serie de todas as pecas no formato atual. So em dev: muda a tag de pecas ja etiquetadas.
- `seed:dev` apaga os dados e recria o cenario de teste (recusa rodar em producao). Alem das contas de demonstracao, gera uma fase de volume (~7 mil vendas, 140 lotes, centenas de revendedoras, clientes, devolucoes e transferencias; ~70 s) para estressar as otimizacoes. `SEED_SCALE=small` pula a fase de volume; `SEED_FACTOR=<n>` multiplica a quantidade (padrao 1).
- O `seed:dev` tambem monta um **catalogo de exemplo** (`seeds/catalog.seed.ts`): 8 modelos visiveis no site (4 destaques, galerias de 1 a 3 imagens, `sort_order`), 1 agendado para o futuro, 1 com galeria mas nao publicado e 1 publicado sem estoque, para exercitar os filtros de `GET /public/v1/catalog`. As imagens sao placeholders (`placehold.co`); as fotos reais da marca substituem. `site_settings` nao e apagado pelo seed (so garante a linha).
- O `seed:dev` tambem monta **contas de clientes e pedidos** (`seeds/accounts.seed.ts`): 10 contas `ACTIVE` (CPF com hash, cifra `v2:` com o id da cliente e mascara; CEP, coordenadas, aceite de termos com `terms_version` e consentimento de marketing com e sem), 2 `PENDING_PROFILE` e 2 `DELETED` anonimizadas (nome "Cliente removida", telefone-marcador `00` + 11 digitos); a mesma cliente em duas carteiras (N:N); 10 revendedoras com `orders_opt_in`; e 16 pedidos em todos os status (`NEW`, `CONTACTED`, `CONFIRMED`, `LOST`, `EXPIRED`) e nos tres modos de atribuicao, com itens e preco gravado: um pedido `NEW` de 3 itens (quantidades 1, 2 e 1), um `NEW` de 1 item e um pedido migrado (`migrated = true`, 1 item, como os leads antigos); os demais tem 1 item. A atribuicao **nao e sorteada**: o seed aplica o mesmo roteamento do backend (raio e faixa de empate de `site_settings`), entao `NEAREST`, `ROUND_ROBIN` (duas revendedoras no mesmo ponto, alternando) e `FALLBACK_ADMIN` (cliente fora do raio) saem da geografia. As contas **nao existem no `cognito-local`** (o `cognito_sub` e ficticio): servem para ver telas, listas e filtros; para entrar no site, cadastre uma conta nova (os codigos saem em `docker compose logs cognito-local`). O cofre de CPF de dev usa chaves de teste definidas no `docker-compose.yml` (`CPF_VAULT_PROVIDER=local`, `CPF_HASH_KEY`, `CPF_VAULT_KEY`); rodando os apps no host (`npm start`), copie-as para `backend/.env.development`.
- O `seed:dev` tambem monta **promocoes de exemplo** (`seeds/promotion.seed.ts`, ao fim, depois do catalogo): uma **ativa** com preco fixo (80% do preco base) no modelo "Anel Ajustavel Flor" com limite de 20 unidades, uma **agendada** ("Brinco Gota Cristal", comeca em 7 dias), uma **encerrada** ("Colar Ponto de Luz") e uma **percentual** de 10% na categoria "Brincos", ativa e sem limite. As janelas sao relativas a "agora" (`timestamptz`) e o seed acha cada promocao pelo nome e a recria, entao rodar de novo deixa o mesmo estado. Para ver o selo, o timer e o `restam N`, abra o card de "Anel Ajustavel Flor" no site (lembre que a vitrine tem cache de ate ~6 min).
- O `seed:dev` tambem monta **regras de carrinho de exemplo** (`seeds/cart-rule.seed.ts`, depois das promocoes): o cupom limitado e ativo `NATAL10` (10% ate R$ 30, 300 usos, 1 por cliente), uma regra automatica por faixa (3 pecas 10%, 5 pecas 15%), "compre 2 brincos, leve 1", um combo de dois modelos ("Brinco Argola Dourada" e "Colar Ponto de Luz") a 85% da soma, o cupom de primeira compra `BEMVINDA15`, uma regra encerrada (`OUTUBRO20`) e um cupom agendado (`JANEIRO10`, comeca em 7 dias). As janelas sao relativas a "agora"; o seed acha cada regra pelo nome (ou codigo) e a recria, junto com os resgates dela, entao rodar de novo deixa o mesmo estado. Para ver o cupom, digite `NATAL10` no carrinho do site (a cotacao nao tem cache).
- `seed:superuser` cria o administrador inicial.

Sempre revise a migracao gerada antes de executa-la em producao. O banco de testes de integracao usa SQLite em `test.sqlite` quando aplicavel.

## Geracao de contrato e cliente

Depois de mudar um DTO, controller ou `@ApiProperty` no backend, gere tudo de uma vez (não precisa do servidor rodando):

```bash
npm run api:generate   # backend/openapi.json -> frontend/src/api (Orval) + frontend/src/types/openapi.d.ts
npm run api:check      # gera de novo e falha se algo gerado não estiver commitado
```

Os arquivos em `frontend/src/api` e `frontend/src/types` sao gerados: nunca edite à mão. Se o tipo gerado não bate com o JSON que a API devolve, corrija o `@ApiProperty` no backend e gere de novo.

Regras para o contrato continuar verdadeiro:

- `operationId` precisa ser único (o Orval junta tudo num `index.ts`).
- Entidade de domínio devolvida direto pela API (ex.: `Product` no estoque da revendedora) precisa de `@ApiProperty`, senão vira `{}` no spec.
- Value objects (`SerialNumber`, `Currency`, `ModelName`) saem como `{ "value": "..." }` quando a entidade é devolvida crua, e como texto quando o controller usa um mapper (ex.: `ProductResponseMapper`). Declare o que realmente sai.

## Fluxo recomendado

1. Crie uma branch a partir de `main`.
2. Altere o modulo mais proximo da regra de negocio.
3. Adicione ou atualize testes unitarios/integracao.
4. Execute `npm run check` e os testes afetados.
5. Execute os builds antes de abrir o pull request.
6. Gere novamente o contrato OpenAPI quando endpoints ou DTOs mudarem.
