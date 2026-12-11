# psj/: marca Preciosas Semijoias sobre o Luxis

Este repositório (`Preciosas-Semijoias/luxis`, "PSJ") espelha o `main` do upstream
`Gabriel-Aguiar-Reis/luxis` com a marca trocada. Ninguém edita o código do app aqui à mão:
tudo vem do upstream e a marca é reaplicada a cada sincronização.

## Peças

| Arquivo | Papel |
|---|---|
| `psj/rules.txt` | Regras de troca de texto (expressões `s///` do perl, aplicadas em ordem). |
| `psj/overlay/**` | Arquivos copiados por cima da árvore (tema, logo etc.). |
| `psj/rebrand.sh <dir>` | Aplica regras + renomeios + overlay + tema e falha se sobrar "luxis". |
| `psj/sync.sh` | Busca o upstream, monta a branch `sync/upstream` e faz o commit (não empurra nada). |
| `psj/UPSTREAM_SHA` | SHA do último `main` do upstream integrado. |
| `.github/workflows/sync-upstream.yml` | Roda o sync, as checagens e promove ou abre PR. |

Testes: `bash psj/test/rebrand.test.sh`, `node psj/test/theme-contrast.test.mjs`,
`bash psj/test/sync.test.sh` (repositórios git locais temporários, sem rede).

## Como a sincronização funciona

Todo dia às 06:00 UTC (e sob demanda) o workflow `Sync upstream`:

1. Faz checkout do `main` do PSJ e roda `psj/sync.sh`, que:
   - busca `main` de `https://github.com/Gabriel-Aguiar-Reis/luxis.git` (público, sem segredo);
   - se esse SHA é o mesmo de `psj/UPSTREAM_SHA`, termina com "nada a fazer";
   - cria `sync/upstream` a partir do `main` do PSJ e troca a árvore pela do upstream,
     **preservando do PSJ** (a versão do upstream nesses caminhos é descartada):
     - `.github/workflows/**`
     - `psj/**`
     - `docs/superpowers/**/2026-12-11-marca-configuravel*`

     Arquivos que existem no PSJ e não existem no upstream (fora dos preservados) somem;
   - roda `psj/rebrand.sh .`, grava `psj/UPSTREAM_SHA` e faz o commit
     `chore(sync): upstream <sha>` (ou `... (rebrand FALHOU)` se o rebrand falhar).
2. Roda as checagens: `npm ci`, `npm run check` (biome), `tsc --noEmit` em `frontend` e
   `backend`, `npm test -w frontend` (vitest), `npm run test:unit -w backend` (jest, sem
   Postgres) e os testes de `psj/test`.
3. **Tudo verde:** `git push origin HEAD:main` (fast-forward, sem force). Se o `main` andou
   durante o job, o push é rejeitado e o job falha; basta rodar de novo.
   **Algo vermelho:** empurra só a branch `sync/upstream` e abre (ou atualiza) uma PR
   para o `main` com o motivo, o fim dos logs e os avisos. O `main` não é tocado e o job
   termina vermelho.

Como a árvore do PSJ não descende do upstream, o histórico não serve para saber o que já foi
integrado; por isso o `psj/UPSTREAM_SHA`.

## Rodar manualmente

```sh
gh workflow run sync-upstream.yml -R Preciosas-Semijoias/luxis
gh run list --workflow sync-upstream.yml -R Preciosas-Semijoias/luxis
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
não existe no PSJ ou tem conteúdo diferente, o job mostra um aviso (resumo da execução,
anotação e corpo da PR de falha). Aplique a mudança à mão num commit normal no PSJ (ou
ignore, se não fizer sentido aqui). O aviso se repete enquanto os arquivos diferirem.

## Trocar o domínio de e-mail

O domínio vem de uma regra única em `psj/rules.txt` (seção 6):

```
s{\@luxis\.(com\.br|dev|local|test|com)\b}{\@preciosas.$1}gi
```

Para usar um domínio real, troque só o lado direito, por exemplo
`{\@preciosassemijoias.com.br}` (escape o `@` como `\@`). Rode `bash psj/test/rebrand.test.sh`
(ajuste as expectativas de e-mail no teste) e faça o commit no `main`; o próximo sync aplica.
Em produção, defina também `EMAIL_FROM`.
