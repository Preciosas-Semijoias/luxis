# syntax=docker/dockerfile:1
#
# Imagem de produção do backend (NestJS + Fastify + TypeORM).
#
# O contexto de build é a RAIZ do monorepo (package.json e package-lock.json ficam lá):
#   docker build -f backend/Dockerfile -t preciosas-backend:local .
#
# Com BuildKit, o arquivo `backend/Dockerfile.dockerignore` é lido no lugar do
# `.dockerignore` da raiz quando se usa `-f backend/Dockerfile`. Por isso o
# arquivo de ignore tem esse nome e fica ao lado deste Dockerfile.
#
# A mesma imagem serve a API e a tarefa avulsa de migração (serviço migracao do Compose):
#   API (padrão):  node dist/src/main
#   Migração:      npm run prod:migration:run     (ver backend/package.json)

# ---------- build ----------
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /app

# Só os manifestos primeiro, para aproveitar o cache das dependências.
# O package.json do frontend é necessário porque o package-lock.json da raiz
# descreve os dois workspaces; o `-w backend` instala apenas o do backend.
COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY site/package.json site/package.json
RUN npm ci -w backend --include-workspace-root

COPY backend/ backend/
RUN npm run build -w backend \
  && npm prune --omit=dev -w backend --include-workspace-root

# ---------- runtime ----------
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS runtime
ENV NODE_ENV=production
WORKDIR /app

# node_modules na raiz do workspace (hoisting) + backend/node_modules (versões que conflitam
# com a raiz, ex.: @fastify/cookie e zod); sem este último a API não sobe
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/backend/package.json ./backend/package.json
COPY --from=build --chown=node:node /app/backend/node_modules ./backend/node_modules
COPY --from=build --chown=node:node /app/backend/dist ./backend/dist

WORKDIR /app/backend
USER node

# Porta padrão da API (variável PORT, padrão 3000 em app-config.service.ts)
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Mesmo caminho do script start:prod (dist/src/main)
CMD ["node", "dist/src/main"]
