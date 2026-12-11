# PSJ: rebrand automático sobre o Luxis — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O PSJ recebe automaticamente o `main` do Luxis com a marca "Preciosas Semijoias" reaplicada por script.

**Architecture:** `psj/rebrand.sh` aplica `psj/rules.txt` (regex ordenadas, específicas antes das genéricas) sobre arquivos rastreados e copia `psj/overlay/**`. Um workflow no PSJ faz fetch do upstream, aplica o rebrand, valida e atualiza o `main`.

**Tech Stack:** bash/perl, GitHub Actions, vitest/jest/biome/tsc do próprio projeto.

**Spec:** `docs/superpowers/specs/2026-12-11-marca-configuravel-design.md`

## Global Constraints

- Tudo em `Preciosas-Semijoias/luxis` (branch `feat/psj-rebrand` a partir de `semijoias/main`, PR para o `main` dele). Nenhum push no repositório `Gabriel-Aguiar-Reis/luxis` e nenhum push em `main` sem a usuária mandar.
- Mapeamentos: `LUXIS`→`PRECIOSAS`, `luxis`→`preciosas`, `Luxis`→`Preciosas Semijoias` (identidade) ou "o sistema" (texto corrido: `o Luxis`, `no Luxis`, `do Luxis`, `ao Luxis`, `pelo Luxis`, `In Luxis`).
- Exceções: URL `Gabriel-Aguiar-Reis/luxis`→`Preciosas-Semijoias/luxis`; `docs/superpowers/**`, `*lock*`, `.git`, `.github/workflows/**` e `psj/**` nunca são reescritos.
- Português do Brasil; commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- Script rodado duas vezes: segunda execução não muda nada (idempotente).
- `Luxis` dentro de frase em `en.json` ("In Luxis you see…") não pode virar "In Preciosas Semijoias".
- Arquivo binário (png) não pode ser tocado pelo `perl`/`sed`.
- Upstream que ganha um arquivo novo com "Luxis": sai rebrandado sem ajuste manual.
- Sync que falha na checagem não toca o `main`.

---

### Task 1: Regras e script de rebrand

**Files:**
- Create: `psj/rules.txt`, `psj/rebrand.sh`, `psj/test/rebrand.test.sh`, `psj/test/fixtures/**`

**Interfaces:**
- Produces: `psj/rebrand.sh <diretório-alvo>` (sai com código ≠ 0 se sobrar `luxis` fora das exceções; idempotente). `rules.txt`: uma regra por linha, `perl` `s///`, aplicada na ordem.

- [ ] **Step 1: Teste** (`rebrand.test.sh`, roda `rebrand.sh` em cópia temporária de `fixtures`): `Bem-vinda ao Luxis`→`Bem-vinda à Preciosas Semijoias`; `o Luxis recalcula`→`o sistema recalcula`; `Luxis: crie sua nova senha`→`Preciosas Semijoias: crie sua nova senha`; `luxis_auth_token`→`preciosas_auth_token`; `LUXIS_PG_TEST_DB`→`PRECIOSAS_PG_TEST_DB`; `a@luxis.dev`→`a@preciosas.dev`; `Gabriel-Aguiar-Reis/luxis`→`Preciosas-Semijoias/luxis`; um `.png` com bytes fixos permanece idêntico; 2ª execução = zero diferenças; arquivo `luxis-light.png` é renomeado.
- [ ] **Step 2:** `bash psj/test/rebrand.test.sh` → FAIL.
- [ ] **Step 3: Implementar** `rebrand.sh`: lista `git ls-files` (ou `find` se não houver git) filtrando exceções e binários (`grep -I`), aplica `rules.txt` com `perl -pi`, `git mv`/`mv` nos nomes com `luxis`, copia `psj/overlay/**`, e termina verificando que não sobrou `luxis` (case-insensitive) fora das exceções.
- [ ] **Step 4:** teste PASS.
- [ ] **Step 5: Commit** `feat(psj): script e regras de rebrand`.

### Task 2: Overlay (tema turquesa e logo)

**Files:**
- Create: `psj/overlay/frontend/src/styles/psj-theme.css`; Modify: `psj/rebrand.sh` (acrescenta `@import "./psj-theme.css";` ao fim de `frontend/src/styles/globals.css` se ausente; ajusta `themeColor` de `frontend/src/app/layout.tsx` para `#faf6f0`/`#0f1f1f`)
- Test: `psj/test/theme-contrast.test.mjs`

- [ ] **Step 1: Teste**: após `rebrand.sh` em cópia do repo, `globals.css` termina com o import (uma vez só, mesmo na 2ª execução); `psj-theme.css` define em `:root` e `.dark` os tokens `--primary`, `--primary-foreground`, `--background`, `--foreground`, `--sidebar`, `--ring`, `--accent`; contraste `--primary`/`--primary-foreground` e `--foreground`/`--background` ≥ 4.5 em light e dark; nenhum token fora de `--badge-*` com matiz 300–340.
- [ ] **Step 2:** `node psj/test/theme-contrast.test.mjs` → FAIL.
- [ ] **Step 3:** escrever `psj-theme.css`. Light: primary `#3c7170`/branco, secondary e accent `#cfe8e7`, destaque dourado `#b8893b` só decorativo, sidebar marfim. Dark: fundo verde-petróleo (~oklch 0.17 0.015 195), primary turquesa claro (~oklch 0.72 0.07 190) com foreground escuro, cartões um degrau acima. Cobrir também `--chart-*`, `--kpi-*`, `--row-active`.
- [ ] **Step 4:** PASS; conferir `/login` e `/home` em light e dark no Chrome headless.
- [ ] **Step 5: Commit** `feat(psj): tema turquesa da logo com light e dark`.

### Task 3: Workflow de sincronização

**Files:**
- Create: `.github/workflows/sync-upstream.yml`, `psj/README.md` (como funciona, como rodar, o que fazer quando falha, como mudar o domínio de e-mail em `rules.txt`)

**Interfaces:**
- Consome: `psj/rebrand.sh <dir>`. Variável opcional `UPSTREAM_REPO` (padrão `Gabriel-Aguiar-Reis/luxis`).

- [ ] **Step 1:** `sync-upstream.yml`: gatilhos `schedule` (diário, 06:00 UTC) e `workflow_dispatch`; `permissions: contents: write, pull-requests: write`; passos: checkout do PSJ `main`; `git remote add upstream https://github.com/${UPSTREAM_REPO}.git` (público, sem segredo) e `fetch upstream main`; se `upstream/main` já estiver integrado, termina; cria a branch `sync/upstream`; troca a árvore para a de `upstream/main` **exceto** `.github/workflows/**` e `psj/**` (mantém os do PSJ) e roda `psj/rebrand.sh .`; commit `chore(sync): upstream <sha>`; se o diff tocar `.github/workflows` do upstream, lista isso como aviso.
- [ ] **Step 2: Checagens** no mesmo workflow antes de promover: `npm ci` e, em `frontend`, `site` e `backend`, `tsc --noEmit`, `biome check` e a suíte unitária (sem Postgres). Verde → `git push origin sync/upstream:main` (fast-forward, base é o `main`); vermelho → empurra só a branch `sync/upstream` e abre/atualiza uma PR com o log, sem tocar o `main`.
- [ ] **Step 3:** validar com `act`/`actionlint` (se houver) ou, após a PR de setup ser mesclada, `gh workflow run sync-upstream.yml -R Preciosas-Semijoias/luxis` e conferir o resultado.
- [ ] **Step 4: Commit** `feat(psj): sincronização automática com o upstream`.

### Task 4: Primeiro rebrand, PR e portões

- [ ] **Step 1:** em `feat/psj-rebrand`, rodar `psj/rebrand.sh .` sobre o PSJ e commitar o resultado em separado (`chore(psj): rebrand inicial luxis→preciosas`); `git grep -i luxis` só pode listar as exceções.
- [ ] **Step 2: Verificação**: `tsc`, `biome`, `vitest` (frontend e site), jest do backend (Postgres real, conforme a memória de testes), `api:check` sem drift; o seed e o login funcionam no compose novo.
- [ ] **Step 3:** abrir PR em `Preciosas-Semijoias/luxis` (base `main`) com a tabela do que foi renomeado e os avisos (banco local zera, cookies novos, AWS cria recursos novos).
- [ ] **Step 4:** depois do merge pela usuária, disparar o workflow manualmente e confirmar o primeiro sync.
