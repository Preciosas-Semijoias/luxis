# syntax=docker/dockerfile:1
#
# Imagem de produção do painel administrativo (Next.js standalone), usada na instância do
# perfil standard (infra/host/compose.yml). O contexto de build é a RAIZ do monorepo:
#   docker build -f frontend/Dockerfile -t preciosas-admin:local \
#     --build-arg NEXT_PUBLIC_API_URL=https://api.<dominio> \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://<dominio> .
#
# Com BuildKit, `frontend/Dockerfile.dockerignore` é lido no lugar do `.dockerignore` da raiz.
#
# Variáveis NEXT_PUBLIC_* são EMBUTIDAS no bundle durante o build (inclusive nas rotas de servidor
# do painel): precisam entrar como --build-arg; a variável de ambiente do contêiner não as altera.

# ---------- build ----------
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

ARG NEXT_PUBLIC_API_URL=""
ARG NEXT_PUBLIC_SITE_URL=""
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL

# Manifestos primeiro (cache das dependências). O package-lock.json da raiz descreve os três
# workspaces, então todos os package.json entram; `-w frontend` instala só o do painel.
COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY site/package.json site/package.json
RUN npm ci -w frontend --include-workspace-root

COPY frontend/ frontend/

# O next.config.ts do painel não declara `output`; o standalone é ligado só no build da imagem
# (dev e CI seguem como estão). Falha alto se o ponto de inserção mudar.
RUN grep -q "reactStrictMode: true," frontend/next.config.ts \
  && sed -i "s/reactStrictMode: true,/reactStrictMode: true,\n  output: 'standalone',/" frontend/next.config.ts \
  && grep -q "output: 'standalone'" frontend/next.config.ts
RUN npm run build -w frontend

# ---------- runtime ----------
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app

# O standalone do monorepo reproduz a árvore a partir da raiz: /app/node_modules (só o que o painel usa)
# e /app/frontend/server.js. Os estáticos e o public não vão no standalone e são copiados à parte.
COPY --from=build --chown=node:node /app/frontend/.next/standalone ./
COPY --from=build --chown=node:node /app/frontend/.next/static ./frontend/.next/static
COPY --from=build --chown=node:node /app/frontend/public ./frontend/public

WORKDIR /app/frontend
USER node

EXPOSE 3000

# A raiz redireciona (307) para o login: qualquer resposta abaixo de 500 indica servidor de pé.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/',{redirect:'manual'}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
