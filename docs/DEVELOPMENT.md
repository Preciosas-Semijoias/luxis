# Desenvolvimento local

## Jeito rápido: tudo no Docker

Com o Docker Desktop aberto, na raiz do projeto:

```bash
npm run dev:setup   # primeira vez: sobe tudo e cria o cenário de teste (~3 min)
npm run dev:up      # nas próximas vezes (os dados ficam guardados)
npm run dev:reset   # apaga os dados e recria o cenário de teste
npm run dev:logs    # acompanha backend, frontend e serviços simulados
npm run dev:down    # desliga tudo
```

| O quê | Onde |
| --- | --- |
| App | http://localhost:3001 |
| API e Swagger | http://localhost:3000/api/docs |
| Serviços simulados: imagens enviadas e e-mails (com links clicáveis) | http://localhost:4010 |
| Caixa de e-mails (Mailpit) | http://localhost:8025 |
| Postgres | `localhost:5433`, usuário e senha `postgres`, banco `preciosas` |

Não precisa de conta no Cloudinary nem no MailerSend: os dois são simulados em `dev/mock-services/server.mjs`.

- **Upload de foto de modelo:** vai para o Cloudinary simulado. A imagem é servida por ele e aparece no painel em `:4010`.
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
- Contas Cloudinary e MailerSend só para produção (em dev são simuladas).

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

Preencha os valores de JWT, banco, CORS, Cloudinary e MailerSend. Nao versione arquivos `.env`.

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
- `seed:dev` apaga os dados e recria o cenario de teste (recusa rodar em producao). Alem das contas de demonstracao, gera uma fase de volume (~7 mil vendas, 140 lotes, centenas de revendedoras, clientes, devolucoes e transferencias; ~70 s) para estressar as otimizacoes. `SEED_SCALE=small` pula a fase de volume; `SEED_FACTOR=<n>` multiplica a quantidade (padrao 1).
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
