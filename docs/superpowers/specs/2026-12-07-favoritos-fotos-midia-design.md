# Favoritos, fotos em 3:4 e mídia na AWS

Projeto de acabamento do catálogo, fora da série das campanhas sazonais (1 carrinho e pedido, 2a promoções, 2b regras de carrinho, **3 banner e tema da campanha**, que continua pendente e vem depois deste). Reúne três coisas que mexem no mesmo cartão e na mesma foto: o **coração de favoritos**, a **nova proporção 3:4** das fotos (e o jeito de mostrá-las) e a **troca do Cloudinary por S3 + CloudFront**, já que a produção está vazia.

## Intenção

O Instagram da marca trabalha forte em 3:4 e as referências (Vivara, Pandora) dão mais espaço à foto. A dona quer que as joias "brilhem": foto maior e mais alta no cartão, mesma estética de hoje (primary, secondary, fundos claros). As clientes querem guardar peças de que gostaram sem ter de pedir já. Como a produção nunca foi usada (nem em adaptação), é o momento barato de tirar o Cloudinary e deixar as imagens na AWS, em vez de construir o recorte 3:4 num serviço que sairia depois.

## Decisões do dono (já tomadas)

- Proporção **3:4**, mesma estética de fundo e paleta atual (`primary`, `secondary`, `bg-secondary/50` etc.).
- Favoritos: **anônima também favorita**, no **localStorage** (como o carrinho). Para a **cliente logada**, o melhor é guardar no **perfil** (servidor), porque assim vira um **indicador** para a administração ver quais peças são as mais favoritadas.
- Coração no canto superior direito do cartão; lista de favoritas para a cliente.
- Cartões do **previewer do admin** acompanham o site (mesma proporção e visual).
- Cronômetro e quantidade de peças da promoção ficam na página da peça (já feito).
- Tirar o Cloudinary agora, junto com o 3:4; a produção está vazia, não há o que migrar.

## Objetivos

- Foto em 3:4 em todo lugar onde a peça aparece: cartão do catálogo, destaques da home, galeria e miniaturas da página da peça, carrinho, drawer de adicionar, previewer do admin.
- Recorte feito **na exibição**, com o original guardado e um **ponto de foco** por foto para a administração corrigir o que o recorte central cortar mal.
- Imagens no **S3 atrás do CloudFront**, envio direto do admin por URL assinada, sem Cloudinary no código, nos mocks, nas variáveis e na documentação.
- Favoritos: botão de coração no cartão e na página da peça, página `/favoritos` com as peças salvas, contador no cabeçalho.

## Não-objetivos

- Lista compartilhável, aviso de queda de preço, mostrar à administração quem favoritou (o indicador é só número agregado, sem nome nem contato), identificar a anônima (o contador é por aparelho, sem dado pessoal).
- Pipeline de variantes pré-geradas (`sharp`/Lambda): o otimizador do Next (`next/image`) já redimensiona e converte formato.
- Migrar fotos do Cloudinary (produção vazia). As peças de dev/seed passam a usar fotos servidas pelo mock de mídia ou por hosts de teste.
- Recorte automático inteligente (equivalente ao `g_auto`): quem corrige é o ponto de foco.
- Mexer na ação "Adicionar" do cartão (continua como você a desenhou), nem na promoção ou no carrinho além da proporção da miniatura.

## Anti-metas

- Foto borrada ou distorcida (nunca esticar; sempre `object-cover` com foco).
- Coração dentro do link do cartão (um `<button>` dentro de `<a>`); o alvo de toque precisa ter 44 px.
- Favorito de peça que saiu do catálogo aparecendo como se estivesse à venda.
- Segredo, ID de conta ou domínio real no repositório (público).

## Restrições

- Terraform no padrão do repositório: perfil `free` (padrão) sem custo fora do free tier; `standard` só com ordem expressa do Gabriel. Nada de `terraform apply` neste projeto: o módulo é escrito, validado (`terraform test` com `mock_provider`) e **não aplicado**.
- Região `us-east-2`; bucket privado, acesso público só pelo CloudFront (OAC), sem ACL pública.
- Site em pt-BR; admin em pt/en.
- Orval/`api:generate` e `api:check` seguem valendo para os contratos novos.

## Desenho (escolhas minhas, para você corrigir)

### 1. Mídia: S3 + CloudFront

- Módulo Terraform `media`: bucket privado (criptografia SSE-S3, bloqueio de acesso público, CORS só para as origens do admin), distribuição CloudFront com OAC e cache longo para `product-models/*` (chaves imutáveis). Entra nos dois perfis (S3 e CloudFront têm camada grátis). Saídas: nome do bucket e domínio da distribuição.
- Permissões (minha decisão): a política IAM (`s3:PutObject` e `s3:DeleteObject` só em `product-models/*`) mora no módulo `media` e é anexada ao papel da tarefa do backend, que entra como variável do módulo (padrão dos outros módulos). Variáveis do backend: região, bucket e domínio da distribuição. O ajuste do foco de uma imagem já enviada usa o endpoint de edição de imagem do modelo (campos `focusX`/`focusY`).
- Envio: `POST /product-models/images/upload-url` (substitui a assinatura do Cloudinary; só ADMIN) devolve uma **URL pré-assinada** (POST com condições) para uma chave `product-models/<uuid>.<ext>`, com condições de `content-type` (jpeg, png, webp) e tamanho máximo (10 MB), validade curta. O admin envia direto ao S3 e grava a URL pública (`https://<domínio-cloudfront>/<chave>`) em `product_model_images`.
- Exclusão: ao remover a imagem ou o modelo, o backend apaga o objeto do S3 (hoje chama `deleteImage` do Cloudinary), sem derrubar a operação se o S3 falhar (log).
- Dev: `dev/mock-services/server.mjs` passa a simular o S3 (aceita o envio da URL assinada e serve o arquivo) no lugar do Cloudinary simulado; mesmas portas e variáveis de ambiente renomeadas. Nenhuma credencial real em dev.
- Remoções: `CloudinaryService`, a rota de assinatura, `use-cloudinary-upload`, `cloudinaryThumb`, `NEXT_PUBLIC_CLOUDINARY_*`, `remotePatterns` do Cloudinary, textos de documentação.
- `product_models.photo_url` (coluna obrigatória herdada) continua espelhando a primeira imagem; o construtor decide se mantém ou se a coluna sai numa migração.

### 2. Foto em 3:4 e ponto de foco

- `product_model_images` ganha `focus_x` e `focus_y` (inteiros de 0 a 100, padrão 50/50; CHECK de faixa).
- Uma função única `photoUrl` / componente `ProductPhoto` (site e admin) recebe a URL, o foco e o contexto de largura (`sizes`) e renderiza `next/image` com `fill`, contêiner `aspect-[3/4]`, `object-cover` e `object-position: {focus_x}% {focus_y}%`. Fundo do contêiner `bg-secondary/50` (o mesmo da galeria atual).
- O `next/image` do site e do admin passa a aceitar o domínio do CloudFront (e o host do mock em dev) em `remotePatterns`. É a função única que isola o armazenamento: trocar de CDN mexe só nela.
- Catálogo, destaques da home, galeria (foto principal e miniaturas), carrinho e drawer usam o mesmo componente; miniaturas pequenas continuam 3:4.
- Admin: o editor de galeria mostra as miniaturas em 3:4 e abre um seletor de foco (clicar na foto grande em 3:4 marca o ponto, com prévia do recorte do cartão); o formulário avisa, sem bloquear, quando a imagem tem menos de 900 × 1200 px.
- A API pública do catálogo devolve `focusX`/`focusY` junto de cada imagem (e a primeira imagem do cartão).

### 3. Favoritos (localStorage para anônima, perfil para logada)

**Anônima.** Chave `luxis.favorites` no localStorage: lista de slugs (máximo 100, mais recentes primeiro), mesmo padrão do carrinho (hook com `useSyncExternalStore`, sincronia entre abas via evento `storage`, tolerante a JSON inválido e a localStorage indisponível).

**Logada.** A fonte da verdade passa a ser o servidor:
- Tabela `customer_favorites` (`customer_id` FK com `ON DELETE CASCADE`, `product_model_id` FK com `ON DELETE CASCADE`, `created_at`; chave primária composta). Máximo de 100 por cliente (a 101ª recusa com mensagem clara). Apagar a conta (LGPD) apaga os favoritos por cascata; entra no export de dados da cliente.
- Endpoints (cliente logada, throttle): `GET /public/v1/me/favorites` (slugs, mais recentes primeiro), `PUT /public/v1/me/favorites/{slug}` e `DELETE /public/v1/me/favorites/{slug}` (idempotentes), `POST /public/v1/me/favorites/merge { slugs }` (junta a lista local ao perfil sem passar do limite; slug desconhecido é ignorado).
- Ao entrar na conta, o site manda a lista local para o `merge` e passa a usar a do servidor; as marcações são otimistas (coração muda na hora, desfaz em erro). Ao sair da conta, a cópia local é esvaziada (aparelho compartilhado) e volta a ser a lista da anônima.
- Os dois modos usam a mesma interface no front (`useFavorites()`), só muda a fonte.

**Anônima também conta (sinal de lead).** O localStorage guarda, além da lista, um `visitorId` aleatório (UUID gerado no primeiro favorito, sem dado pessoal). Cada favoritar/desfavoritar da anônima avisa o servidor em segundo plano (`PUT`/`DELETE /public/v1/catalog/{slug}/anonymous-favorite` com o `visitorId` no corpo; sem cookie, sem IP gravado). Tabela `anonymous_favorites` (`visitor_id` uuid, `product_model_id` FK `ON DELETE CASCADE`, `created_at`; chave primária composta, máximo de 100 por visitante). Throttle por IP, falha silenciosa (nunca atrapalha o coração) e limite de criações para o número não ser inflado à mão. Ao entrar na conta, o `merge` leva as peças do `visitorId` para `customer_favorites` e apaga as linhas anônimas desse visitante, para ninguém contar em dobro. Linhas anônimas sem atividade há 12 meses são apagadas por rotina (retenção). A Política de privacidade (rascunho) ganha uma linha explicando o contador anônimo; texto a ser revisado junto do restante pelo jurídico.

**Indicador para a administração.** Números agregados, sem nome nem lista de quem favoritou: `favoritesCount` por modelo, separado em `loggedFavorites` (clientes logadas) e `anonymousFavorites` (aparelhos), no DTO de listagem do catálogo do admin, calculados em lote (um `GROUP BY` por tabela por página, sem N+1).

**Onde o indicador aparece no admin:** (1) previewer do catálogo e a tabela de peças do catálogo; (2) **tela de modelos** (coluna "Favoritos" na DataTable, ordenável, com logadas e anônimas no tooltip, e o número também no painel de detalhe do modelo); (3) **tela de categorias** (coluna "Favoritos" com a soma dos modelos da categoria, ordenável, e o modelo mais favoritado da categoria no detalhe). Todas leem a mesma contagem em lote (a de categoria soma por `category_id` num único `GROUP BY`), sem N+1 e sem contar duas vezes uma mesma peça. Aparece como "♥ N" (soma) no cartão do previewer e na tabela de peças, com os dois números no tooltip, ordenação e filtro "mais favoritadas" na página Catálogo e um destaque "mais favoritadas" (top 5) na aba de destaques.

**Interface.**
- Coração (ícone `HeartIcon`, `aria-pressed`, rótulo "Favoritar {nome}") no canto superior direito da foto do cartão, fora do `<a>`, alvo de 44 px, preenchido na cor `primary` quando salvo; o mesmo botão na página da peça.
- Página `/favoritos`: busca as peças salvas em lote por um endpoint público novo (`GET /public/v1/catalog/by-slugs?slugs=a,b,c`, até 100 slugs, mesma visibilidade e mesmos preços/promoções do catálogo), mostra o mesmo cartão do catálogo; slug que não existe mais no catálogo vira "Esta peça saiu do catálogo" com botão de remover. Estado vazio com chamada para o catálogo. Para anônima, um aviso discreto "Entre na sua conta para guardar seus favoritos neste e em outros aparelhos".
- Cabeçalho: ícone de coração com contador ao lado do carrinho.
- Previewer do admin: o cartão mostra o coração inativo (sem ação) e o contador `♥ N` (seção 4).

### 4. Catálogo do admin (previewer) espelhando o site

Pedido explícito do dono: o catálogo do Luxis (página Catálogo do admin, `frontend/src/components/catalog/preview/`) tem de **refletir o cartão atual do site**, não o antigo. O que o site tem hoje (novo `ProductCard` do dono, mais as mudanças deste projeto) passa para o previewer:
- foto em **3:4** com `object-position` do ponto de foco e fundo `bg-secondary/50` (`PieceImage` deixa de ser `aspect-square`);
- nome em até duas linhas com a largura inteira do cartão, preço (ou de/por da promoção, com o preço riscado que some em espaço apertado) com a mesma tipografia, botão de carrinho no canto inferior direito e coração inativo no canto superior direito;
- as abas do previewer (Destaques, Catálogo, Peça, Fora do ar) usam o mesmo cartão, nos aparelhos desktop e mobile do `site-chrome`, e a aba "Peça" mostra a galeria em 3:4;
- as classes de design do site já vêm espelhadas no admin com prefixo `site-*`; o cartão do previewer deve usar o mesmo markup e as mesmas classes do `ProductCard` do site (a ideia é um teste que compare a estrutura/classes principais, ou um componente compartilhado se o construtor achar viável), para que uma mudança futura num dos lados não deixe o outro para trás;
- controles de curadoria (arrastar, destacar, editar) continuam sob o cartão, fora do espelho do site.

## Abordagens consideradas

- **A (escolhida): S3 + CloudFront, original guardado, recorte na exibição com ponto de foco e `next/image`.** Menos peças móveis: o Next já redimensiona e converte formato; o foco dá controle onde o recorte central falha; a produção vazia remove o custo de migração.
- **B: manter o Cloudinary e usar `ar_3:4,c_fill,g_auto`.** Recorte automático melhor sem trabalho, mas adia a saída do Cloudinary e constrói o 3:4 num serviço que sairia depois. Preterida por você.
- **C: S3 + variantes pré-geradas no envio (`sharp`/Lambda).** Imagens já no tamanho certo e CDN puro, mas exige pipeline, processamento no backend ou Lambda, e variantes a manter; ganho pequeno neste volume.
- Favoritos só no localStorage (descartado depois da conversa): simples, mas não gera o indicador para a administração e some ao trocar de aparelho. Escolhido: localStorage para anônima e perfil no servidor para logada, com junção ao entrar.

## Em aberto para o construtor

- Forma exata da URL pré-assinada (POST com política x PUT) e como o mock de dev a simula.
- Se `product_models.photo_url` sai numa migração ou continua espelhando a primeira imagem.
- Regras do otimizador do Next em produção (ECS ou Amplify): limites de tamanho, cache e `sizes` por contexto.
- Textos pt-BR (site) e pt/en (admin), Ajuda e tour do previewer, seeds com imagens servidas pelo mock.
- Tamanho do seletor de foco no admin em telas pequenas.
