# Campanha: banner, tema e ofertas ancoradas — design

Projeto 3 da série de campanhas sazonais (1 carrinho e pedido, 2a promoções, 2b regras de carrinho, **3 este**). Os três primeiros mexem em preço e pedido. Este muda a **cara do site** durante uma campanha (Natal, Dia das Mães, Páscoa...) e dá à campanha o papel de "dona" das promoções e cupons dela.

## Intenção

As administradoras querem montar uma campanha sozinhas, pelo Luxis: escolher o visual (cabeçalho e cores), ver o resultado antes de publicar, e ligar a ela as promoções e cupons. Na janela da campanha o site muda; fora dela volta ao padrão, e as ofertas ligadas encerram junto, sem esquecer uma promoção de Natal rodando em janeiro.

## Decisões do dono (já tomadas)

- Cores: **nunca cor livre**. A administradora escolhe uma **paleta pronta** de um conjunto amplo mas fechado. O site só tem tema claro.
- A administradora **vê o resultado num previewer** (celular e desktop) antes de publicar.
- Na campanha: a **primeira imagem da home** pode ser trocada por uma imagem própria da campanha (opcional, uma para desktop e outra para celular, para deixar o site mais agradável) e o **cabeçalho do Catálogo** muda (hoje é título + frase sobre fundo secundário), mais as cores.
- O cabeçalho é **mais alto** que o de hoje, para ser versátil, e tem **três modos**: **só texto** (outro título e frase), **banner** (imagem larga com a arte pronta, sem texto do sistema) e **hero** (imagem com o texto **ao lado**; no celular, imagem em cima e texto embaixo).
- Cada campanha tem **versão desktop e versão celular**, cada uma com a sua imagem.
- Imagens e texto são editados pelo Luxis com **arrastar e soltar**, no previewer ou em campos do formulário (aceitam arquivo).
- A campanha **ancora promoções e cupons**. Quem manda nas datas é a campanha: ela tem uma janela; a promoção/cupom ligado mantém as suas datas, mas **sem passar da janela**. Ao acabar a campanha, o visual volta ao padrão e as ofertas dela encerram junto.
- **Uma campanha ativa por vez.** Janelas que se cruzam são recusadas ao salvar (com aviso de qual campanha conflita). Futura fica agendada; em andamento pode ser **estendida ou encurtada** (inclusive encerrada antes da hora).

## Objetivos

- **Estender e encurtar** a janela de uma campanha (agendada, em andamento ou até depois de encerrada recentemente) com as ofertas ligadas acompanhando, sem criar conflito.
- Entidade **campanha** com janela, paleta, modo de cabeçalho, textos e imagens (desktop e celular).
- Site: tema da campanha ativa aplicado ao site inteiro (variáveis de CSS no servidor), cabeçalho do Catálogo e primeira imagem da home no modo escolhido.
- Admin: página "Campanhas" (DataTable + painel de edição no padrão do projeto) com previewer mobile/desktop e arrastar e soltar.
- Vínculo opcional promoção → campanha e cupom → campanha, com a regra da janela.
- Contraste do texto garantido em **todas** as paletas (WCAG AA), verificado por teste.

## Não-objetivos

- Cor livre, tema escuro, duas campanhas simultâneas, campanha por categoria ou por região.
- Timer ou contagem regressiva da campanha (promoções já têm o seu).
- Cupom aplicado sozinho pelo banner (o cupom continua sendo digitado); e-mail ou WhatsApp da campanha.
- Fontes e logotipo por campanha.

## Anti-objetivos (seria falha mesmo funcionando)

- Texto ilegível numa paleta (contraste abaixo de AA em qualquer par texto/fundo usado pelo site).
- Página que pisca do tema padrão para o da campanha.
- Campanha vencida ainda aparecendo, ou promoção da campanha continuando depois dela.
- Imagem esticada, cortada de forma ruim ou pesada demais no celular.

## Abordagens consideradas

- **A (escolhida): tema por variáveis de CSS, lido no servidor.** O layout já busca as configurações do site (revalidação de 60 s); passa a buscar também a campanha ativa e injeta um `<style>` que troca os tokens de cor pela paleta. O cabeçalho do Catálogo e a imagem da home leem a mesma campanha. Sem piscar, funciona sem JavaScript, e o previewer reaproveita a mesma paleta e o mesmo componente. A campanha entra e sai em até 60 s depois da data.
- **B: tema aplicado no navegador depois do carregamento.** Mais simples, mas a página aparece no tema padrão e depois muda, e sem JavaScript não há campanha. Descartada.
- **C: temas fixos no código, escolhidos por código de campanha.** Seguro e rápido, mas cada paleta nova exige deploy; contraria a ideia de a administradora montar a campanha sozinha. Descartada.

## Desenho (escolhas minhas, para você corrigir)

**Dados.** `campaigns`: id, nome, `starts_at`, `ends_at`, `palette` (chave do conjunto fechado), `header_mode` (`TEXT | BANNER | HERO`), `title`, `subtitle`, `button_label` (opcional), `hero_side` (`LEFT | RIGHT`, só no modo HERO), imagens: `desktop_image_url`, `mobile_image_url` (+ `focus_x/focus_y` por imagem, como as fotos de peça), `home_title`, `home_text` (opcionais), `home_desktop_image_url`/`home_mobile_image_url` para o bloco da primeira imagem da home (opcionais; se vazias, a home mantém a imagem padrão e **nunca reaproveita** a imagem do cabeçalho), criada por. `promotions.campaign_id` e `cart_rules.campaign_id` (ou o nome real da tabela de cupons), nulos por padrão, com FK `ON DELETE SET NULL`.

**Estado calculado.** Agendada, ativa, encerrada, como nas promoções. "Ativa" = `starts_at <= agora < ends_at`. **Encerrar antes da hora é encurtar**: `ends_at` passa a ser agora. Uma única ativa por vez: validação ao salvar (sobreposição de janelas, inclusive ao estender (a nova data final não pode entrar na janela da campanha seguinte)).

**Regra da janela.** Promoção ou cupom ligado a uma campanha deve ter `starts_at`/`ends_at` dentro da janela dela. Ao ligar, o sistema recusa se a janela dele passa da campanha, ou oferece ajustar. **Estender.** Mudar `ends_at` para depois: permitido se não cruzar a campanha seguinte (o aviso diz qual). As ofertas ligadas **não estendem sozinhas** (cada uma mantém as suas datas); a tela mostra as que acabavam junto com a campanha e oferece estender todas, ou só algumas, para a nova data, numa confirmação única. Também vale estender o início para antes (campanha agendada que começa mais cedo), com a mesma regra. Uma campanha já encerrada pode ser reaberta estendendo `ends_at` se nenhuma outra tomou o lugar.

**Encurtar.** Mudar `ends_at` para antes (ou para agora, o "encerrar antes"): as ofertas ligadas cuja janela passaria da nova data são **encerradas junto**, com a lista mostrada antes de confirmar (e a opção de desligar alguma do vínculo para ela seguir solta). Encurtar o início para depois funciona do mesmo jeito para as ofertas que começavam antes.

Desligar do vínculo é permitido (a oferta passa a ser solta).

**Paletas.** Um conjunto fechado definido num arquivo único e compartilhado (admin e site): cada paleta define os tokens do tema (primary, primary-hover, secondary, secondary-hover, accent, accent-hover, accent-strong, background, surface, text, muted, border, border-strong). Conjunto inicial (a refinar com testes de contraste): Padrão (verde-água), Natal (vinho e dourado), Dia das Mães (rosé), Páscoa (lavanda), Namorados (vermelho), Black Friday (grafite e dourado), Verão (coral e turquesa), Outono (terracota). Um **teste** calcula o contraste de todos os pares texto/fundo que o site usa (texto sobre background/surface/secondary, branco sobre primary, accent-strong sobre background, etc.) e falha abaixo de AA (4,5:1; 3:1 para texto grande e ícones). Nenhuma paleta entra no conjunto sem passar.

**Site.** Novo endpoint público `GET /public/v1/campaign/active` (campanha ativa ou vazio; só dados públicos). `site/src/app/[locale]/layout.tsx` busca (mesma revalidação) e injeta `<style>` em `<html>` com os tokens da paleta (`:root { --color-primary: ... }`), sem alterar classes. `PageHeader` do Catálogo ganha o modo da campanha (componente de cabeçalho de campanha com os três modos, responsivo: troca de imagem por `<picture>` mobile/desktop, `next/image`, sem esticar); a primeira imagem da home usa a imagem própria da campanha (desktop e celular), se houver; o **título e o texto do bloco da home também podem mudar** com a campanha (campos `home_title` e `home_text`, opcionais: vazio mantém o texto padrão do site, e cada um pode ser trocado sozinho). O resto da home segue o tema de cores. O botão do cabeçalho ("Ver ofertas", opcional) leva a `/catalogo?campanha=<slug>`, que filtra as peças com promoção ligada à campanha. Sem campanha ativa, tudo igual a hoje.

**Admin.** Página "Campanhas" (DataTable no padrão do projeto, estado calculado, painel de edição): nome, janela, paleta (grade de amostras), modo do cabeçalho, textos, lado do hero, botão, imagens desktop/celular com **arrastar e soltar** (campos que aceitam arquivo e a área da imagem no previewer; mesmo envio direto ao S3, política própria para a pasta de campanhas, formatos e limite de peso próprios) e **ponto de foco**. Previewer lado a lado ou alternado (desktop/celular) com a paleta e o cabeçalho aplicados (reaproveita o componente do site e as variáveis de CSS; o previewer do catálogo atual é a base). Lista das promoções e cupons ligados, com ligar/desligar e o aviso de janela. Só a administração cria e edita; ações: duplicar, estender, encurtar/encerrar antes, arquivar.

**Mídia.** As imagens vão ao mesmo bucket das fotos de peça (`campaigns/<uuid>.<ext>`), com a mesma política de envio (tipo, tamanho, validade, chave por UUID) e miniatura derivada para o admin. Tamanhos recomendados exibidos no formulário (desktop largo, celular alto) com aviso de resolução baixa, como nas fotos.

**LGPD e privacidade.** Nada pessoal; sem rastreio novo.

## Chamadas minhas depois da leitura do revisor (para você conferir)

- **Encerrar junto = reescrever `ends_at`.** A campanha tem só `ends_at` (encerrar antes = `ends_at` agora). Ao encurtar, as ofertas ligadas cuja janela passaria da nova data têm o **`ends_at` reescrito** para a nova data (não usa o `ended_at` manual das promoções, que não tem volta). Assim estender e reabrir funcionam: ao estender, a tela oferece devolver a data final às ofertas que foram encurtadas por causa da campanha. Ofertas que a administradora **encerrou à mão** (`ended_at`) continuam encerradas e nunca reabrem sozinhas.
- **Cupons inclui todas as regras de carrinho**, com e sem código (desconto no pedido, compre X leve Y, combo, cupom). Todas entram na regra da janela, no encerramento junto e na lista do painel.
- **Texto só pelos campos do formulário.** Arrastar e soltar vale para **imagens** (no previewer ou nos campos); o texto não é editado direto no previewer, que só mostra o resultado em tempo real.
- **Arquivar** esconde a campanha da lista padrão (há filtro "arquivadas"). Só encerrada ou agendada pode ser arquivada (em andamento: encurtar primeiro). Arquivada não conta na regra de sobreposição, e os vínculos continuam para o histórico.

## O que fica para o construtor

- Nome real da tabela e do módulo de cupons (`cart-rule`) e do ajuste de FK.
- Valores exatos das paletas e dos pares de contraste (o teste decide); número final de paletas.
- Dimensões e pesos recomendados das imagens; formatos aceitos (jpeg/png/webp como as fotos).
- Cache e invalidação: aceitar até 60 s de atraso; se for preciso, revalidação por tag ao salvar.
- Textos pt-BR do admin e da Ajuda/tour; slug da campanha (derivado do nome) para o filtro do catálogo.
- Forma do filtro por campanha no catálogo e do estado "campanha sem ofertas".
