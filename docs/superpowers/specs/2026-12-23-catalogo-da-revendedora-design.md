# Catálogo da revendedora (link compartilhável)

## Intenção

A revendedora quer mandar um link para a cliente com as peças que ela tem em estoque, em vez de fotografar e enviar peça por peça. A venda que nasce do link é dela.

## Objetivos

- Link de catálogo por revendedora, com o mesmo layout do catálogo público.
- Só aparecem as peças que estão com ela, acompanhando o estoque sem ação manual.
- Campanha como já é hoje: banner, cores, preço riscado no cartão e selo, prazo e "restam N" na página da peça.
- Pedido feito pelo link vai para ela.

## Fora do escopo

Selo novo por campanha; preço próprio da revendedora; quantidade em estoque visível; reserva de peça; estatística de acesso; gestão do link pelo admin; pedido sem login; aviso no painel sobre peças que não aparecem.

## Restrições

- Instância única pequena (t4g.small), sem CDN; nenhuma infraestrutura nova.
- A resposta pública continua sem número de série, custo, quantidade, endereço, coordenadas ou id de usuário.
- **Revisão de regra:** a spec `2026-12-04-institucional-catalogo-aws-design.md` diz que a resposta pública nunca contém o dono da peça. O link da revendedora é a exceção, por ato dela ao ativá-lo. Registrar isso naquela spec e em `docs/LGPD.md`.

## Abordagens

1. **Rota própria no site (`/r/<código>`) e escopo na API pública atual.** Reaproveita visibilidade, preço, promoção e componentes; exige que todos os links internos respeitem o escopo. **Escolhida.**
2. **Parâmetro `?r=<código>` em `/catalogo`.** Menos rotas, mas qualquer link que esqueça o parâmetro joga a cliente no catálogo geral, e o cache se mistura.
3. **Gerar PDF ou imagens.** Não acompanha o estoque nem segue o layout.

## Comportamento

### Painel da revendedora

Em "Meu estoque" (`/my-space/inventory`), botão "Compartilhar catálogo":

- sem link ativo: "Ativar link", com uma frase dizendo que quem tiver o link verá o primeiro nome dela e as peças que estão com ela;
- com link: endereço, "Copiar", "Gerar novo link" (o antigo deixa de funcionar) e "Desativar".

Só a própria revendedora gerencia. Ativar exige telefone que vire número de WhatsApp.

### O link

- Código aleatório, não sequencial, minúsculo, sem ponto, com pelo menos 10 caracteres, único. Um por revendedora.
- Vale enquanto ela for revendedora ativa, com o link ativado e telefone válido.
- Desativado ou trocado, para de funcionar em até cerca de 1 minuto (sem `stale-while-revalidate` longo nas rotas do link). O pedido confere na hora.
- Independe de `orders_opt_in` (que trata de clientes desconhecidas vindas do site) e de ela ter localização.

### Site

- `/r/<código>`: listagem com o título "Peças disponíveis com <primeiro nome>", banner e tema da campanha, busca, categorias (só as que têm peça dela), filtro de campanha e paginação.
- `/r/<código>/<slug>`: página da peça. `/r/<código>/carrinho`: carrinho.
- Peça visível: mesma regra do catálogo geral (publicada, ativa, com foto) **e** ao menos uma unidade `ASSIGNED` no estoque dela. Modelo não publicado ou sem foto não aparece.
- Venda, devolução ou transferência ainda pendente não tira a peça do link (igual ao estoque hoje).
- Preço e promoções iguais aos do catálogo geral, inclusive cupom e regras de carrinho.
- Dentro do link, logo, menu "Catálogo", botão da campanha e demais links de peça ficam em `/r/<código>`. As páginas institucionais continuam acessíveis.
- **O escopo vale durante a visita** (até fechar a aba), inclusive nas páginas institucionais, na home, em "conta" e na 404: logo, menu e botões de catálogo levam a `/r/<código>`, o carrinho é o do link, e o WhatsApp da administração (rodapé, contato e demais) fica escondido. O telefone da revendedora continua aparecendo só no pedido. Os destaques do catálogo geral na home não aparecem. Abrir o site em outra aba é o site normal. (opção escolhida; a alternativa era só uma vitrine filtrada)
- Somem dentro do link: favoritar, "estoque na sua região" e o botão de WhatsApp da peça (hoje vai para a administração).
- Dentro do link o Instagram da administração também fica escondido, como o WhatsApp.
- Carrinho separado do geral e de outros links (chave própria por código); o cupom segue o mesmo isolamento.
- `noindex`, fora do sitemap.
- Link inexistente ou desativado: "Este catálogo não está mais disponível. Fale com quem te enviou." Estoque vazio: estado vazio da listagem. Peça que saiu do estoque: "Esta peça não está mais disponível", com volta para a lista dela.

### Pedido

- Mesmo fluxo de hoje: login, cadastro completo, confirmação e WhatsApp. O site volta para o carrinho do link depois do login.
- O pedido leva o código do link; o servidor resolve a revendedora, sem roteamento por distância.
- Novo valor de `assigned_by`: `CATALOG_LINK` (migração da restrição), sem distância. Não altera `last_order_at` (não mexe no rodízio dos pedidos gerais).
- Peça que ela não tem mais (zero unidades): recusada como indisponível. Essa conferência é nova; hoje o pedido não olha o estoque de uma revendedora específica. Quantidade acima do que ela tem: o pedido é aceito e ela resolve no atendimento, como no fluxo atual.
- Link desativado no momento de confirmar: erro claro, **nunca** redireciona o pedido para outra pessoa.
- A idempotência de 10 minutos passa a considerar a revendedora: o mesmo carrinho em outro link ou no catálogo geral é outro pedido.
- A expiração do pedido aberto anterior (carrinho alterado) vale só dentro do mesmo link, ou só dentro do catálogo geral: são compras paralelas. A exclusão de reservas de promoção na cotação segue a mesma regra. (decisão do projeto, revisável)
- O pedido aparece para ela em "pedidos" como os demais.

## Testes que o plano precisa cobrir

- Escopo: peça de outra revendedora, vendida ou em estoque central não aparece em listagem, peça por slug, slug antigo, categorias e filtro de campanha.
- Vazamento: respostas do link não trazem campos proibidos.
- Pedido: vai para a dona do link; idempotência entre links; link desativado.
- Site: nenhum link leva para fora do escopo; carrinhos não se misturam.

## Base do trabalho

Há um endurecimento de segurança não commitado na árvore (`site/src/proxy.ts`, `server-fetch.ts`, `page-rate-limit.ts`, limite por cliente). Construir por cima dele depois de commitado, e incluir `/r/` no limite de páginas do site.

## A cargo de quem constrói

Nomes de colunas, rotas da API e componentes; como passar o escopo aos componentes existentes; cache.
