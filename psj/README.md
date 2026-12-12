# psj/: marca Preciosas Semijoias sobre o Luxis

Este repositório (`Preciosas-Semijoias/luxis`, "PSJ") espelha o `main` do upstream
`Gabriel-Aguiar-Reis/luxis` com a marca trocada. Ninguém edita o código do app aqui à mão:
tudo vem do upstream e a marca é reaplicada a cada sincronização.

## Peças

| Arquivo | Papel |
|---|---|
| `psj/rules.txt` | Regras de troca de texto (expressões `s///` do perl, aplicadas em ordem). |
| `psj/overlay/**` | Arquivos copiados por cima da árvore (tema, logo, ícones). |
| `psj/rebrand.sh <dir>` | Aplica regras + renomeios + overlay + tema e falha se sobrar "luxis". |
| `psj/sync.sh` | Busca o upstream, monta a branch `sync/upstream` e faz o commit (não empurra nada). |
| `psj/checks.sh [--plan]` | Checagens descobertas pelos workspaces da raiz (`--plan` só lista). |
| `psj/UPSTREAM_SHA` | SHA do último `main` do upstream integrado. |
| `.github/workflows/sync-upstream.yml` | Roda o sync, as checagens e promove ou abre PR. |

Testes: `bash psj/test/rebrand.test.sh`, `node psj/test/theme-contrast.test.mjs`,
`bash psj/test/sync.test.sh` (repositórios git locais temporários, sem rede),
`bash psj/test/checks.test.sh` (descoberta de workspaces com npm falso).

## Como a sincronização funciona

Todo dia às 06:00 UTC (e sob demanda) o workflow `Sync upstream` roda quatro jobs:

1. **`sync`** (`contents: write`, não roda npm nem código do upstream): faz checkout do
   `main` do PSJ e roda `psj/sync.sh`, que:
   - busca `main` de `https://github.com/Gabriel-Aguiar-Reis/luxis.git` (público, sem segredo);
   - se esse SHA é o mesmo de `psj/UPSTREAM_SHA`, termina com "nada a fazer" (os outros
     jobs não rodam), a não ser que a execução manual tenha `force` ligado (ver
     "Rodar manualmente");
   - cria `sync/upstream` a partir do `main` do PSJ e troca a árvore pela do upstream,
     **preservando do PSJ** (a versão do upstream nesses caminhos é descartada):
     - `.github/workflows/**`
     - `psj/**`
     - `docs/superpowers/**/2026-12-11-marca-configuravel*`

     Arquivos que existem no PSJ e não existem no upstream (fora dos preservados) somem;
   - roda `psj/rebrand.sh .`, grava `psj/UPSTREAM_SHA`, faz o commit
     `chore(sync): upstream <sha>` (ou `... (rebrand FALHOU)`; `... (reaplicado)` com `force`)
     e informa o `sync_sha`. O corpo do commit lista os workflows do upstream que diferem dos
     do PSJ (ver "Mudanças de workflow no upstream são manuais").

   Depois empurra esse commit para a branch `sync/upstream` (só ela; com
   `--force-with-lease`, porque a branch é refeita do `main` a cada execução).
2. **`checks`** (`contents: read`): checkout do `sync_sha` exato, sem credencial salva e sem
   cache do npm; `psj/checks.sh` roda `npm ci`, as checagens por workspace (abaixo) e os
   testes de `psj/test`. Não roda se o rebrand falhou.
3. **`promote`** (`contents: write`, não roda código): só quando `sync` e `checks` passaram.
   Confere que o `main` remoto ainda é o do início do job e que o `sync_sha` é filho direto
   dele, e faz `git push origin <sync_sha>:main` (fast-forward, sem force). Se o `main`
   andou, falha sem empurrar; basta rodar de novo. Fecha uma PR de falha antiga.
4. **`report`** (`pull-requests: write`, sem checkout): quando o rebrand falhou ou `checks`
   não passou, abre (ou atualiza) a PR de `sync/upstream` para o `main` com o motivo, o fim
   dos logs e os avisos. O `main` não é tocado e a execução termina vermelha. **Não faça merge
   dessa PR** (o corpo dela diz isso): ela contém justamente o que não passou. Enquanto a falha
   estiver aberta, o `main` continua com o `psj/UPSTREAM_SHA` antigo, então a execução diária
   reconstrói a branch e roda todas as checagens de novo, todo dia, até passar.

### Checagens por workspace

`psj/checks.sh` lê `workspaces` do `package.json` da raiz (aceita `"dir"` e `"dir/*"`) e, para
cada workspace com `package.json`, roda:

| Tipo | Comando |
|---|---|
| lint | `npm run check -w <ws>` (script `check`, obrigatório) |
| typecheck | `npm run typecheck -w <ws>` se existir; senão `tsc --noEmit` se houver `tsconfig.json` |
| unit | `npm run test:unit -w <ws>` se existir; senão `npm run test -w <ws>` |

Hoje isso dá biome + `tsc` + vitest no `frontend` e biome + `tsc` + jest unitário (sem
Postgres) no `backend`. Um workspace novo do upstream (por exemplo `site/`) entra sozinho.
**Se um workspace não tiver como fazer alguma das três checagens, ou se existir um
`package.json` fora dos workspaces** (até 3 níveis, fora de `psj/`), a checagem falha e o
sync vira PR: adicione o script no upstream (ou o diretório aos `workspaces`) antes de
integrar. Para ver o plano sem rodar nada: `bash psj/checks.sh --plan`.

### Risco que sobra

O job `checks` executa código do upstream (`npm ci` com scripts de ciclo de vida, testes),
mas com um token só de leitura, sem credencial no `.git/config` e sem cache compartilhado;
ele não consegue empurrar para o `main` nem para a branch. O que ele ainda pode fazer:
alterar os próprios logs (que vão para a PR) e escrever no cache do Actions do repositório
(nenhum workflow do PSJ usa cache hoje; não adicione `cache: npm` sem rever isso). Além disso,
quando as checagens passam, o código do upstream entra no `main` por definição. Isso é
aceitável porque o upstream é o repositório da própria dona; se um dia não for, a promoção
automática deve virar PR obrigatória.

Como a árvore do PSJ não descende do upstream, o histórico não serve para saber o que já foi
integrado; por isso o `psj/UPSTREAM_SHA`.

## Rodar manualmente

```sh
gh workflow run sync-upstream.yml -R Preciosas-Semijoias/luxis
gh run list --workflow sync-upstream.yml -R Preciosas-Semijoias/luxis
```

**`force`** (entrada booleana do disparo manual, padrão `false`): refaz o sync mesmo com o
upstream já integrado. Serve para aplicar ao **mesmo** upstream uma mudança feita no `main` do
PSJ em `psj/rules.txt`, `psj/overlay` ou `psj/rebrand.sh`; sem `force` o job diz "nada a fazer"
porque só compara o SHA do upstream. Se a árvore rebrandada sair igual à do `main`, não há
commit ("nada a commitar"). Com mudança, o commit sai como `chore(sync): upstream <sha>
(reaplicado)` e passa pelas mesmas checagens e promoção. A entrada chega ao `psj/sync.sh` pela
variável `SYNC_FORCE` (`env:`), nunca interpolada no script.

```sh
gh workflow run sync-upstream.yml -R Preciosas-Semijoias/luxis -f force=true
```

Para ver o resultado do rebrand localmente, sem empurrar nada (num clone limpo do PSJ, no `main`):

```sh
bash psj/sync.sh          # cria/recria a branch local sync/upstream
git checkout main         # volta; nada foi enviado
```

## Quando falha

- **PR "chore(sync): upstream … (falhou)" aberta:** leia o motivo na PR e no log da execução.
  - *Rebrand falhou* (sobrou "luxis" em algum arquivo): ajuste `psj/rules.txt` (ou
    `psj/overlay`) no `main` do PSJ e rode o workflow de novo. A branch `sync/upstream` é
    refeita do zero a cada execução, então não corrija o código do app nela.
  - *Checagem falhou*: se o erro também existe no upstream, corrija lá; se é causado pelo
    rebrand, corrija as regras aqui. Depois rode o workflow de novo. Quando um sync passa, a
    PR antiga é fechada sozinha.
- **"Não consegui abrir a PR":** em *Settings > Actions > General*, ligue *Allow GitHub
  Actions to create and approve pull requests*, ou abra a PR à mão a partir da branch
  `sync/upstream` (o link vem no erro).
- **"Push para o main rejeitado":** alguém empurrou para o `main` durante o job (ou há
  proteção de branch que barra o `github-actions[bot]`). Nada foi forçado; rode de novo ou
  ajuste a proteção.
- **`psj/sync.sh falhou (rc=…)`:** erro antes do commit (upstream inacessível, árvore suja,
  etc.). Veja o log do passo.

## Mudanças de workflow no upstream são manuais

O `GITHUB_TOKEN` não pode criar nem alterar arquivos em `.github/workflows`, então o sync
**nunca** copia workflows do upstream. Quando um arquivo de `.github/workflows` do upstream
não existe no PSJ ou tem conteúdo diferente, o job avisa:

- sync verde: no resumo da execução (e anotação) e no **corpo do commit** de sync que vai
  para o `main` (`git log` mostra a lista);
- sync vermelho: também no corpo da PR de falha.

A comparação é do arquivo cru do upstream contra o do PSJ. Um workflow que você copiou e
**adaptou** à mão continua diferente e o aviso se repete a cada sync; isso é esperado (confira
se a diferença é só a sua adaptação).

Aplique a mudança à mão num commit normal no PSJ (ou ignore, se não fizer sentido aqui). Cuidados:

- **Workflow copiado não passa pelo rebrand.** O `rebrand.sh` não reescreve nem varre
  `.github/workflows/*`. Exemplo: o `deploy-backend.yml` do upstream usa por padrão
  `luxis-backend`, `luxis-cluster` e `luxis-migrate`, enquanto a infra rebrandada cria
  recursos `preciosas-*`. Adapte esses nomes (e qualquer "luxis") à mão ao copiar, ou defina
  as variáveis do repositório que ele lê (`ECR_REPOSITORY`, `ECS_CLUSTER`, `ECS_SERVICE`,
  `ECS_TASK_FAMILY`, `ECS_MIGRATE_FAMILY`).
- **Deploy não dispara sozinho depois de um sync.** O `promote` empurra para o `main` com o
  `GITHUB_TOKEN`, e push feito com esse token não dispara workflows `on: push`. Os `deploy-*`
  (on push no `main`) **não rodam** depois de um sync; dispare à mão:
  `gh workflow run deploy-backend.yml -R Preciosas-Semijoias/luxis` (idem para os outros).
  O workflow de sync não tem permissão `actions: write` de propósito.

Outros arquivos de `.github` que **não** são workflows (por exemplo `dependabot.yml`,
`CODEOWNERS`, `.github/actions/**`) vêm do upstream como qualquer arquivo e passam a valer no
PSJ assim que um sync entra no `main`.

## Trocar o domínio de e-mail

O domínio vem de uma regra única em `psj/rules.txt` (seção 6):

```
s{\@luxis\.(com\.br|dev|local|test|com)\b}{\@preciosas.$1}gi
```

Para usar um domínio real, troque só o lado direito, por exemplo
`{\@preciosassemijoias.com.br}` (escape o `@` como `\@`). Rode `bash psj/test/rebrand.test.sh`
(ajuste as expectativas de e-mail no teste) e faça o commit no `main`. O sync diário só refaz a
árvore quando o upstream muda; para aplicar já, rode o workflow com `force`
(`gh workflow run sync-upstream.yml -R Preciosas-Semijoias/luxis -f force=true`).
Em produção, defina também `EMAIL_FROM`.

## Regras que mexem em formato

- **Identificadores compostos** (`psj/rules.txt` seção 6b): "Luxis" encostada em letra,
  dígito, `-` ou `_` vira "Preciosas" sem espaço (`X-Luxis-Client` → `X-Preciosas-Client`,
  `IdentidadesDoLuxis` → `IdentidadesDaPreciosas`). A varredura final do `rebrand.sh` falha se
  sobrar "Preciosas Semijoias" encostada num identificador (o `\n` de uma string não conta).
- **Largura de linha** (seção 8): a marca nova é mais longa e algumas linhas passam de 80
  colunas, o que o biome reprova. As regras quebram as formas já vistas (texto de JSX, tag com
  atributos, `expect(...).toBe(...)`, propriedade depois de `expect(`, objeto de uma
  propriedade, objeto literal de strings, `.setItem(...)`) do jeito do `biome format`
  (conferido em `psj/test/expected/largura.tsx`). **Forma nova** que estoure 80 colunas faz o
  `check` falhar e o sync vira PR de falha: acrescente a forma na seção 8, com caso na fixture,
  e rode o workflow de novo.

## Ver a marca da Preciosas no checkout do Luxis (`npm run hml`)

Para ver o resultado final com a marca da Preciosas enquanto desenvolve no Luxis, sem alterá-lo.
No checkout do Luxis (o script `dev/hml.sh` e o `npm run hml` ficam no Luxis):

```bash
npm run hml                 # painel http://localhost:3101 e loja http://localhost:3102
npm run hml -- --port 3200  # painel 3200, loja 3201
```

Roda contra o **mesmo backend e banco de desenvolvimento** do Luxis (`http://localhost:3000`;
se estiver fora do ar, o script roda `npm run dev:up`). A cópia rebrandada fica em
`~/.cache/psj-preview/<pasta>`; o checkout do Luxis não é alterado. Para isso usa o perfil
`label` do rebrand (`psj/rules-label.txt`): só texto visível, logo e tema mudam; banco, cookies,
bucket, cabeçalhos e e-mails continuam como no Luxis (senão o banco de dev não bateria).

O `hml.sh` busca as ferramentas em `semijoias/main`. Antes de mergear uma PR, use uma cópia
local: `PSJ_DIR=/caminho/do/psj npm run hml`. Variante sem Docker, com API simulada e rebrand
completo (o mesmo do sync, útil para conferir identificadores): `bash psj/preview.sh --mock`.
O primeiro uso copia ~1,5 GB (cerca de 1 minuto); os seguintes são incrementais.

## Pendências

- **Logo (resolvido):** a logo da marca (PDF do Canva) está arquivada em `psj/brand/` (PDFs
  vetoriais sem fundo, PNGs transparentes nas variantes clara e escura, e o coração com o "TT"
  isolado; o PDF original do Canva fica fora do repositório público porque traz o nome de uma
  pessoa nos metadados). Ela entra pelo overlay: painel de login e redefinição de senha
  (`frontend/public/preciosas-light.png`), ícone da aba (`favicon-preciosas.png`, `icon.tsx`,
  `apple-icon.tsx`) e avatar da loja (`site/public/brand/avatar.webp`). Para trocar a logo,
  substitua esses arquivos no overlay e rode o workflow com `force`.
- **Domínio de e-mail `preciosas.dev` é provisório:** troque na regra da seção 6 de
  `psj/rules.txt` (ver "Trocar o domínio de e-mail").
- **Stack renomeado não verificado de ponta a ponta:** o `docker compose` (projeto
  `preciosas`), o seed completo e o login com ele não foram exercitados (o compose usa as
  mesmas portas do de desenvolvimento do Luxis). Migrações e drift foram rodados em Postgres
  real; testes e checagens passam.
