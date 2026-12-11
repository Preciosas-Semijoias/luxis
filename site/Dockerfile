# syntax=docker/dockerfile:1
#
# Imagem de produção do site institucional (Next.js standalone), usada no modo `ecs` do perfil
# standard do Terraform (infra/modules/frontends). O contexto de build é a RAIZ do monorepo:
#   docker build -f site/Dockerfile -t preciosas-site:local \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://<dominio> \
#     --build-arg MEDIA_PUBLIC_BASE_URL=https://<dominio-cloudfront> .
#
# Com BuildKit, `site/Dockerfile.dockerignore` é lido no lugar do `.dockerignore` da raiz.
#
# Variáveis NEXT_PUBLIC_* são EMBUTIDAS no bundle durante o build: precisam entrar como --build-arg
# (a variável de ambiente da tarefa ECS não as altera no navegador). BACKEND_URL, TRUST_PROXY_HOPS e
# SITE_PROXY_SECRET são lidas em tempo de execução e vêm da task definition (Terraform).

# ---------- build ----------
FROM node:26-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

ARG NEXT_PUBLIC_SITE_URL=""
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL

# O next.config.ts lê MEDIA_PUBLIC_BASE_URL no build (remotePatterns do next/image): vai como --build-arg.
ARG MEDIA_PUBLIC_BASE_URL=""
ENV MEDIA_PUBLIC_BASE_URL=$MEDIA_PUBLIC_BASE_URL

# Manifestos primeiro (cache das dependências). O package-lock.json da raiz descreve os três
# workspaces, então todos os package.json entram.
COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY site/package.json site/package.json
RUN npm ci -w site --include-workspace-root

COPY site/ site/

# O next.config.ts do site não declara `output`; o standalone é ligado só no build da imagem
# (dev e CI seguem como estão). Falha alto se o ponto de inserção mudar.
RUN grep -q "reactStrictMode: true," site/next.config.ts \
  && sed -i "s/reactStrictMode: true,/reactStrictMode: true,\n  output: 'standalone',/" site/next.config.ts \
  && grep -q "output: 'standalone'" site/next.config.ts
RUN npm run build -w site

# ---------- runtime ----------
FROM node:26-bookworm-slim AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app

# O standalone do monorepo reproduz a árvore a partir da raiz: /app/node_modules (só o que o site usa)
# e /app/site/server.js. Os estáticos e o public não vão no standalone e são copiados à parte.
COPY --from=build --chown=node:node /app/site/.next/standalone ./
COPY --from=build --chown=node:node /app/site/.next/static ./site/.next/static
COPY --from=build --chown=node:node /app/site/public ./site/public

WORKDIR /app/site
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
