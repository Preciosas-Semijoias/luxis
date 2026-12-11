# Preciosas Semijoias (PSJ): rebrand automático sobre o Luxis (design)

## Intenção
`Gabriel-Aguiar-Reis/luxis` (upstream) continua "Luxis". `Preciosas-Semijoias/luxis` (PSJ) recebe sozinho tudo que entra no `main` do upstream, **menos a marca**: cada sincronização reaplica um script de rebrand, então o PSJ nunca perde a marca e o upstream nunca precisa saber dela. Luxis não está em produção, então o rebrand inclui identificadores internos, e-mails e infra.

## Estado atual
`semijoias/main` == `luxis/main` (`dd8a48d7`), igualado em 2026-12-11 por fast-forward.

## Objetivos
- `psj/rebrand.sh` + `psj/rules.txt`: renomeio determinista e idempotente de todo o conteúdo rastreado.
- `psj/overlay/`: arquivos só do PSJ (tema turquesa, logo) copiados por cima após o script.
- Workflow `sync-upstream.yml` no PSJ: agendado (diário) e manual; busca `main` do upstream, aplica script e overlay, roda checagens e, se tudo passar, entra no `main`; se falhar, abre/atualiza uma PR com o erro e não entra.
- Marca: "Preciosas Semijoias" nos pontos de identidade (título, menus, login, PDF, e-mails, Swagger); "o sistema" em texto corrido; `luxis`→`preciosas`, `LUXIS_`→`PRECIOSAS_`.
- Tema padrão com as cores da logo (turquesa `#3c7170`, `#cfe8e7`, dourado `#b8893b`, marfim `#faf6f0`), light e dark.

## Não-objetivos
- Nada de configuração por env nem módulo `brand` (era para o desenho de repositório único, descartado).
- Não alterar o upstream; não renomear o repositório no GitHub (o PSJ continua `luxis` lá).

## Abordagens
1. Merge direto upstream→PSJ: conflita em ~830 arquivos a cada sync. Descartada.
2. Upstream configurável por env: não cobre renomeio de identificadores internos. Descartada.
3. **Escolhida:** rebrand reaplicado (script + overlay) a cada sync.

## Decisões
- Entrada automática no `main` quando as checagens passam (decisão da usuária).
- O workflow empurra para o `main` com o `GITHUB_TOKEN`, que **não pode** alterar `.github/workflows/**`: a sincronização exclui essa pasta; mudanças de workflow do upstream viram aviso na PR e são aplicadas à mão.
- Tema entra como `psj-theme.css` importado no fim de `globals.css` pelo script (sobrescreve tokens sem depender do conteúdo do upstream).
- Domínio dos e-mails: ainda não informado. Padrão `preciosas.dev` (regra única em `rules.txt`); produção deve definir `EMAIL_FROM`.
- Logo: `luxis-light.png` vira `preciosas-light.png` com a imagem atual até haver o arquivo em alta.
