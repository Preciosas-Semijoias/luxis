# LGPD: mapa de dados, direitos, retenção e incidentes

> **Rascunho — pendente de revisão por profissional habilitado (H4); não constitui aconselhamento jurídico.**
> Este documento descreve **o que o código faz hoje** (conferido em 2026-12-05 na branch `task/2.11-lgpd`, sobre a integração até a tarefa 2.7). As **bases legais são PROPOSTAS** para o jurídico validar. Onde falta informação que só a administração tem, o texto usa `[A PREENCHER: ...]`.

Textos públicos derivados deste documento: `site/src/content/legal/privacy.ts`, `terms.ts` e `consent.ts` (versão `CONSENT_VERSION = '2026-12-rascunho'`). Lista dos marcadores: `site/PLACEHOLDERS.md`.

**Escopo.** Dados da cliente do site e da cliente cadastrada por revendedora (`customers`). Dados de revendedoras e do painel entram só na medida em que cruzam com a cliente (seção 2, últimas linhas).

**Situação das tarefas citadas.** 2.3 (cofre de CPF), 2.4 (autenticação), 2.5 (perfil e direitos), 2.6 (localização da revendedora) e 2.7 (carteira) estão integradas. 2.8 (pedidos e roteamento) está integrada e, no projeto 1 das campanhas, o antigo "lead" virou o **pedido** (`orders`, com itens em `order_items`); a rotina de retenção dos pedidos existe (seção 4). A interface da cliente (2.9) também não existe ainda: os direitos abaixo funcionam pela API (`/public/v1/me`).

## 1. Papéis

| Papel | Quem | Observação |
|---|---|---|
| Controlador | `[A PREENCHER: razão social]`, CNPJ `[A PREENCHER: CNPJ]`, endereço `[A PREENCHER: endereço]` | A marca. Papel a confirmar pelo jurídico (H4). |
| Encarregado (DPO) | `[A PREENCHER: nome do encarregado]` | Canal: `[A PREENCHER: e-mail do canal do titular]`. |
| Operadores | AWS (Cognito, SES, KMS, Amazon Location, EC2, RDS, CloudWatch, SSM), ViaCEP | Seção 5. |
| Revendedora | Recebe nome e telefone da cliente (pedido ou carteira) | **Pergunta aberta para o H4:** a revendedora é controladora própria do que recebe/lança (cliente cadastrada à mão) ou operadora da marca? |

## 2. Mapa de dados

Colunas e rotas conferidas em `backend/src/modules/customer`, `customer-auth`, `shared/infra/persistence/typeorm/customer` e nas migrações `1789080200000` (clientes) e `1789080300000` (usuárias). "Admin" inclui a administração; "assistente" é o perfil interno de apoio.

| Dado | Finalidade | Base legal PROPOSTA (art. 7º) | Onde fica | Quem acessa | Prazo | Como sai / é apagado |
|---|---|---|---|---|---|---|
| E-mail | Entrar na conta; códigos de confirmação e recuperação | Execução de contrato / procedimentos preliminares (V) | Cognito (user pool de clientes) e `customers.email` (citext, único) | A cliente; admin vê o e-mail; assistente e revendedora **não** | Conta ativa. Não confirmada: **7 dias** | `GET /me/export`; `DELETE /me` apaga no Cognito e zera `email` na anonimização |
| Senha | Autenticar | Execução de contrato (V) | **Só no Cognito.** O backend a recebe em trânsito (BFF) e não a grava; `password` está no redact dos logs | Ninguém | Conta ativa | Some com a conta no Cognito |
| Nome | Identificar a cliente; mostrar à revendedora | Execução de contrato / proc. preliminares (V) | `customers.name` | Admin, assistente; revendedora (carteira ou pedido) | Conta ativa | Exportação; anonimização vira `Cliente removida`, ou a linha é apagada |
| Telefone | Contato da revendedora por WhatsApp | Execução de contrato / proc. preliminares (V) | `customers.phone` | Idem nome | Conta ativa | Exportação; anonimização vira um marcador por linha, `00` + 11 dígitos (lacuna 3) |
| CPF | Identificar com segurança, evitar duplicidade, vincular cadastro antigo da mesma pessoa | **Legítimo interesse (IX)** (prevenção a duplicidade/fraude) ou execução de contrato. **O H4 deve decidir se o CPF é necessário**: hoje o perfil só fica `ACTIVE` com CPF (lacuna 8) | `customers.cpf_cipher` (AES-256-GCM, formato `v2:` local ou `v2k:` KMS, com o id da cliente no contexto de cifra; KMS em produção, chave local no perfil `free`; lacuna 15), `cpf_hash` (HMAC-SHA256, único parcial, só para busca) e `cpf_mask` (`***.***.***-NN`) | Ninguém decifra, **exceto `GET /me/export` da própria cliente**. Admin e assistente veem a máscara; revendedora não vê CPF | Conta ativa | Exportação (decifrado só para ela); anonimização zera os três campos |
| CEP | Achar a revendedora mais próxima | Execução de contrato / proc. preliminares (V) | `customers.cep` (8 dígitos, **em texto**, sem cifra) | A cliente (perfil e exportação). Nenhuma outra resposta o devolve (campo fora das visões de admin, assistente e revendedora) | Conta ativa | Exportação; anonimização zera |
| Coordenadas aproximadas | Roteamento por distância | Idem CEP | `customers.lat`/`lng`, arredondadas a **2 casas (≈ 1 km)** | Só o backend; a cliente vê na exportação (`approximateLocation`); nunca em endpoint público | Conta ativa | Exportação; anonimização zera |
| Aceite dos termos | Prova do aceite | Cumprimento de obrigação legal / exercício regular de direitos | `customers.terms_accepted_at` (data) e `customers.terms_version` (versão do texto aceito, enviada pelo site em `consentVersion`; vazia nos aceites anteriores ao registro da versão: lacuna 5) | A cliente; admin | Conta ativa | Exportação; anonimização zera |
| Consentimento de novidades | Enviar novidades por e-mail (**ainda não existe envio**: lacuna 6) | **Consentimento (I)** | `customers.marketing_consent` e `marketing_consent_at` | A cliente; admin | Até a revogação ou a exclusão | Revogável em `PATCH /me`; exportação; anonimização zera |
| Pedidos (antes "leads") | Ligar a cliente à revendedora, acompanhar o contato e, na confirmação, gerar a venda | Execução de contrato / proc. preliminares (V) | `orders`: `code`, `customer_id`, `reseller_id` (nulo = administração), `assigned_by`, `distance_km` (interna), `status` (`NEW`, `CONTACTED`, `CONFIRMED`, `LOST`, `EXPIRED`), `wa_opened_at`, `migrated`, datas. **Itens** em `order_items`: modelo, quantidade, **preço unitário gravado pelo servidor ao fechar o carrinho**, disponibilidade (tenho/não tenho) e quantidade retirada na confirmação. O carrinho em si fica só no navegador (`localStorage`) até ser fechado. A mensagem do WhatsApp leva só o código do pedido: **nenhum valor nem dado pessoal** | Revendedora atribuída (**nome e telefone da cliente; nunca CPF, e-mail ou CEP**); admin | `NEW` sem andamento vira `EXPIRED` em **14 dias**; apagados (com os itens) em **24 meses** (ADR-4b) | Exportação (`orders`, com os itens: nome, quantidade e preço unitário; sem revendedora nem distância; via `ExportContributor`); apagados com a linha da cliente; purge dos antigos (seção 4) |
| Promoções e contagem de peças na região | Mostrar preço promocional e quantas peças há perto da cliente | Não é dado pessoal da cliente: promoções (`promotions`, `promotion_targets`) guardam nome da campanha, datas, valor, limite e consumo, **sem dado pessoal** (só `created_by`, o id da administradora que a criou). A contagem "N peças na sua região" é **agregada** (soma de unidades das revendedoras dentro do raio), calculada no momento a partir das coordenadas aproximadas da cliente logada, sem gravar a consulta, **sem nome, id nem localização de revendedora**, e a resposta é `private, no-store`. O `remaining` público é um número, sem pedido, cliente nem revendedora | `promotions`, `promotion_targets`; o item do pedido guarda `promotion_id` e `base_price` (dentro de `orders`, com os prazos dele) | Admin (promoções); cliente logada (a contagem) | Sem prazo próprio; os itens saem com o pedido em 24 meses | Promoção não é apagada com a cliente (não a identifica); o item do pedido sai com o pedido |
| Regras de carrinho, cupons e cotação do carrinho | Aplicar desconto no pedido e limitar o uso do cupom | Não é dado pessoal da cliente: `cart_rules` guarda nome da campanha, código, datas, valores e consumo, **sem dado pessoal** (só `created_by`, o id da administração). Os resgates (`cart_rule_redemptions`, um para toda regra aplicada na confirmação, com ou sem limite) guardam apenas o **vínculo** regra, pedido e cliente (para o limite por cliente e para consumir a regra de primeira compra uma vez por cliente) e o valor do desconto; a primeira compra em si é medida por `sales` (e por pedido `CONFIRMED`), não pelos resgates; `order_applied_rules` e `order_items.discount` guardam a foto do desconto no pedido. A cotação pública (`POST /public/v1/cart/quote`) é anônima, **não grava nada** e não usa cookie próprio | `cart_rules`, `cart_rule_customers` (regra exclusiva: ids de clientes), `cart_rule_redemptions`, `order_applied_rules` | Administração; a cliente vê só o próprio desconto no pedido | Enquanto o pedido existir | Segue o pedido: apagar o pedido apaga o resgate (`ON DELETE CASCADE`); apagar a cliente (sem venda nem carteira) apaga também a lista de exclusivas e os resgates dela (`ON DELETE CASCADE`, migração `1789082200000`); a anonimização da cliente mantém o vínculo, sem identificar |
| Favoritos da conta | Guardar peças de que a cliente gostou (até 100) | Execução de contrato / proc. preliminares (V) | `customer_favorites` (`customer_id`, modelo, data), `ON DELETE CASCADE` | A cliente; a administração só vê **contagens agregadas** por peça, nunca quem favoritou | Conta ativa | Exportação (`favorites`, lista de slugs); apagada junto com a conta (`DELETE /me`) |
| Contador anônimo de favoritos | Saber quais peças atraem interesse, sem identificar ninguém | Legítimo interesse (IX); não identifica a pessoa | `anonymous_favorites` (`visitor_id` = UUID aleatório gerado no navegador, modelo, data). Sem cookie, sem IP gravado (o IP só alimenta o limitador em memória, agrupado por /64 no IPv6) | Ninguém lê linha a linha; a administração vê só o total | **12 meses** sem atividade | Rotina diária `FAVORITES_PURGE_ENABLED`; ao entrar na conta, o merge apaga as linhas do `visitorId`; o localStorage da lista local fica no aparelho da pessoa |
| Vendas ligadas à cliente | Registro financeiro da revendedora | Obrigação legal / exercício regular de direitos (II, VI) | `sales.customer_id` (FK `FK_sales_customer`, `ON DELETE RESTRICT`: lacuna 4) | Revendedora dona da venda; admin | `[A PREENCHER: prazo de guarda dos registros de venda]` | A linha da cliente é **anonimizada**, não apagada, quando há venda ou carteira |
| Cliente lançada por revendedora (`LEGACY`) | Carteira da revendedora | Legítimo interesse / execução de contrato (a confirmar; ver papéis) | `customers` (nome, telefone) e `customer_portfolio_customers` | Revendedora da carteira; admin; assistente | Enquanto estiver em alguma carteira | Revendedora remove da própria carteira; a linha só some se `LEGACY` e sem outra carteira |
| Registros técnicos (IP, navegador, rota, status) | Segurança e diagnóstico | Legítimo interesse (IX); **H4 avalie a guarda de registros de acesso do Marco Civil da Internet** | CloudWatch Logs do backend e dos sites (`log_retention_days`, padrão **30 dias**). Pino omite `cpf`, `email`, `phone`, `authorization`, `cookie`, `password`, `code`, tokens (**não** omite `cep` nem nome: lacuna 1) | Equipe técnica | 30 dias | Expira sozinho |
| Limitadores de taxa | Conter abuso | Legítimo interesse (IX) | **Memória** do processo; chaves por SHA-256 com sal do processo (nem `sub` nem IP em claro) | Ninguém | Janelas de até 1 h; somem ao reiniciar | Automático |
| Cookies `preciosas_session` e `preciosas_refresh` | Manter a sessão | Estritamente necessários (execução de contrato) | Navegador da cliente: `httpOnly`, `sameSite=lax`, `secure` (menos em dev/teste). Sessão: `path=/`, vida do token de acesso (`expiresIn` do Cognito, 3600 s se o Cognito não informar). Refresh: `path=/public/v1/auth`, **30 dias** | Só o backend | Sessão ≈ 1 h; refresh 30 dias | `POST /auth/logout` revoga o refresh e limpa os cookies |
| Cópias de segurança do banco | Recuperação | Legítimo interesse (IX) | RDS (`backup_retention_period = 7`, perfil `standard`) | Operação | **7 dias** | Expira; dado apagado persiste na cópia até lá |
| Revendedora: residência, telefone, e-mail | Cadastro e roteamento | Execução de contrato | `users` (residência é **uma string única**: `rua, nº - bairro, cidade - UF, CEP, país`); `lat`/`lng`, `orders_opt_in`, `last_order_at` (2.6) | O próprio usuário e admin veem lat/lng, opt-in e último pedido; **`GET /users` ainda mostra a residência a outras revendedoras** (lacuna 7) | Vínculo ativo | Fora do escopo desta tarefa |
| Revendedora: primeiro nome e sortimento no link do catálogo | Deixar quem recebeu o link ver as peças que estão com ela e pedir a ela | Execução de contrato / ativação por ela própria | `users.catalog_code` (código aleatório). A resposta pública traz só o primeiro nome e as peças disponíveis, **sem** quantidade, número de série, custo, endereço, telefone ou id (o telefone segue aparecendo só no pedido) | **Quem tiver o link**, depois que a revendedora o ativa em "Meu estoque" | Enquanto o link estiver ativo | Ela desativa ou gera outro (o antigo para de funcionar); o link também deixa de valer se ela sair do papel de revendedora, for desativada ou ficar sem WhatsApp válido. O código continua guardado: se ela for desativada e depois reativada (ou recuperar o papel ou o WhatsApp), o link antigo **volta a funcionar**, a menos que ela o desative |

Não há cookie de publicidade nem de análise no `site/` (busca por `gtag`, `analytics` e `document.cookie` em `site/src` sem ocorrências).

## 3. Direitos do titular: como a cliente exerce cada um hoje

Todas as rotas são sobre a conta do token (`sub`), sem id na URL (sem IDOR), com `Cache-Control: no-store` nas respostas de dados. Hoje só existe a API; a interface do site é a tarefa 2.9.

| Direito (art. 18) | Como funciona hoje | O que falta |
|---|---|---|
| Confirmação e acesso | `GET /public/v1/me` (perfil, CPF só mascarado) e `GET /public/v1/me/export` (JSON com perfil, CPF decifrado, consentimentos, localização aproximada e `orders` com os itens). Limite de **3 exportações por hora** por conta e 20 por hora por IP | Botão no site (2.9). Não lista **quem recebeu** os dados (revendedoras) |
| Correção | `PATCH /me` (nome, telefone, CEP). Trocar CPF já definido **não é permitido** pela API (409 genérico) | Canal do encarregado para troca de CPF (processo manual ainda não definido) |
| Eliminação | `DELETE /public/v1/me` (10 por hora). **Cognito primeiro**: se falhar, 502 e nada muda no banco, a cliente repete. Depois: com venda ou carteira, **anonimiza** (`name = Cliente removida`, `phone = 00000000000`, `email`, `cpf_*`, `cep`, `lat`, `lng`, `cognito_sub`, consentimentos zerados, `status = DELETED`); sem venda nem carteira, **apaga a linha**. Idempotente | Pedidos da cliente anonimizada ficam até o purge de 24 meses (ADR-4c: apagados antes só quando a linha da cliente é apagada). Backups de até 7 dias |
| Portabilidade | O JSON da exportação | Formato estruturado documentado só pelo OpenAPI |
| Retirada do consentimento de novidades | `PATCH /me` com `marketingConsent: false` (grava a nova data) | Interface (2.9); nenhum envio existe ainda |
| Informação sobre compartilhamento | Política de privacidade (rascunho) | Texto revisado e publicado (H4) |
| Oposição / revisão de decisão automatizada | **Sem fluxo.** O roteamento dos pedidos é automático (distância, estoque, opt-in); o texto o descreve nos Termos | H4 decide se exige canal de revisão |
| Pedido que a API não cobre | **Sem canal operacional**: depende de `[A PREENCHER: e-mail do canal do titular]` e de um procedimento interno (quem atende, prazo `[A PREENCHER]`, registro dos pedidos) | Administração |

## 4. Retenção: rotinas reais

| Dado | Prazo | Rotina | Estado |
|---|---|---|---|
| Contas não confirmadas | **7 dias** (`PURGE_AFTER_DAYS = 7`) | `CustomerAccountPurgeService` (`backend/src/modules/customer-auth/application/services/customer-account-purge.service.ts`): `setInterval` iniciado no `onModuleInit`, primeira execução 1 min após subir e depois **a cada 24 h**; lista as contas não confirmadas há mais de 7 dias no Cognito e as apaga, **até 100 por execução** (`PURGE_BATCH_LIMIT`; o excedente fica para o dia seguinte). Liga com `CUSTOMER_PURGE_ENABLED` (`true`/`false`); sem a variável, **só em produção**. O log traz só contagens: `Remoção de contas não confirmadas: N removidas, M falhas` | **Integrada (2.4)** |
| Pedidos (e itens) | **14 dias** para expirar `NEW` sem andamento; **24 meses** para apagar (ADR-4b) | `OrderRetentionService` (`backend/src/modules/order/application/services/order-retention.service.ts`): uma execução por dia, a primeira 1 min depois de subir; log só com contagens. Liga com `LEAD_RETENTION_ENABLED` (nome mantido da época dos leads; sem a variável, só em produção) | **Integrada**; confirmar o prazo com o H4 |
| Favoritos anônimos | **12 meses** sem atividade | `PurgeStaleAnonymousFavoritesService` (`backend/src/modules/favorite/application/services/purge-stale-anonymous-favorites.service.ts`): uma vez por dia, a primeira 2 min depois de subir; log só com a contagem. Liga com `FAVORITES_PURGE_ENABLED` (sem a variável, só em produção) | Implementada |
| Histórico de ações (`audit_log`) | **12 meses** | `AuditRetentionService` (`backend/src/modules/audit/application/services/audit-retention.service.ts`): uma vez por dia, a primeira 1 min depois de subir. Só a função `preciosas_purge_audit_log()` apaga, e só o que venceu | Implementado |
| Registros técnicos | 30 dias | `retention_in_days` dos grupos do CloudWatch (Terraform) | Em vigor (infra) |
| Backups do RDS | 7 dias | `backup_retention_period = 7` (perfil `standard`) | Em vigor no `standard` |
| Conta confirmada | Enquanto existir | Só sai por `DELETE /me` | Sem expiração por inatividade (lacuna 9) |

Limite das rotinas: rodam **dentro do processo do backend**, uma vez por dia por processo. Com mais de um processo, cada um executa o purge (idempotente, sem dano). Se o processo reiniciar com frequência, a janela de 1 minuto e o timer de 24 h recomeçam. Como conferir e desligar: `docs/OPERATIONS.md`, seção "Retenção de dados da cliente".

### Histórico de ações

Para saber quem fez o quê (segurança e prestação de contas; base proposta: legítimo interesse, art. 7º IX, a confirmar pelo H4). Gatilhos do banco gravam cada mudança (antes e depois) e a aplicação grava entradas, saídas, trocas de senha e acessos recusados, com data, autor, IP e rota.

- **Nunca gravados:** senha, hash, tokens, código do catálogo, `cpf_hash`, `cpf_cipher`, `cpf_mask` e `cognito_sub`.
- **Cliente:** nome, telefone, e-mail, CEP e coordenadas aparecem como `***`. Quando a própria cliente age, só o identificador é guardado; o nome é buscado no cadastro na hora da consulta, e some junto com a exclusão ou anonimização.
- **Equipe (administração, assistente, revendedoras):** nome, sobrenome, e-mail, telefone, papel, situação e o IP de quem agiu ficam os 12 meses, mesmo depois de a conta ser excluída. Endereço e coordenadas aparecem como `***`.
- **Quem vê:** só a administração, em Configurações. Ninguém edita nem apaga pela aplicação.

## 5. Operadores e transferência internacional

| Operador | O que recebe | Região | Observação |
|---|---|---|---|
| AWS Cognito | E-mail, senha, status de confirmação | `us-east-2` (Ohio, EUA) | Pool só de clientes; esquema quase imutável |
| AWS SES | E-mail e conteúdo dos e-mails de conta | `us-east-2` | Hoje o pedido de saída do sandbox declara **só e-mail transacional, sem marketing** (`docs/OPERATIONS.md`): se as novidades forem enviadas, esse pedido e o texto precisam mudar |
| AWS KMS | Chave de dados do CPF (`alias/preciosas-cpf`, `EncryptionContext {purpose: preciosas-cpf, customer_id: <id da cliente>}`); o CPF em claro não vai ao KMS | `us-east-2` | Perfil `standard`; no `free` o cofre usa AES-GCM com chave em SSM |
| Amazon Location | Texto de endereço montado a partir do CEP (bairro, cidade, UF); **sem nome, e-mail ou telefone** | `us-east-2` | Sem índice configurado, cai no centroide da UF |
| ViaCEP (`viacep.com.br`) | Só o CEP, na URL | Terceiro fora da AWS; país não verificado | **Não é operador contratado**: serviço público sem contrato. H4 avalia se basta ou se convém trocar por base própria |
| AWS EC2, RDS, CloudWatch, SSM | Todos os dados do mapa | `us-east-2` | Hospedagem |

**Transferência internacional.** Os dados ficam em `us-east-2`, fora do Brasil. Base a definir pelo jurídico (art. 33): `[A PREENCHER: base legal da transferência internacional]`. Contrato e termos de proteção de dados da AWS: o H4 confere se cobrem este caso. As imagens do catálogo ficam em S3 + CloudFront (mesma conta AWS) e não contêm dado de cliente.

## 6. Incidentes: esqueleto de plano de resposta

Esqueleto para a administração e o jurídico completarem. Nada aqui foi testado em exercício.

1. **Detectar e registrar.** Fontes: alarmes do CloudWatch (`docs/OPERATIONS.md`, "Se um alarme disparar"), relato de cliente ou revendedora, aviso da AWS. Quem recebe: `[A PREENCHER: responsável técnico]`. Registrar data, hora, quem viu, o que viu.
2. **Conter.** Revogar credenciais e tokens afetados (rotação de segredos: `docs/OPERATIONS.md`, "Rotacionar segredos"); desativar a rota ou o `CUSTOMER_PURGE_ENABLED` se for a causa; preservar logs (30 dias).
3. **Telefone anonimizado (resolvido).** A coluna `customers.phone` segue NOT NULL, mas a anonimização não grava mais um valor único compartilhado: grava um marcador por cliente, `00` + 11 dígitos derivados do id (`anonymizedPhoneFor`, MD5 só para espalhar; o `00` é um DDD inexistente, então nunca é um número real). O marcador passa no VO de telefone (10 a 13 dígitos) e não há índice único em `phone`, então nada quebra; a unicidade não é garantida (11 dígitos de espaço), apenas improvável de colidir. A migração `1789080700000` converteu as linhas já anonimizadas (`DELETED` com `00000000000`). Tornar `phone` anulável fica como opção futura (mexe em todo consumidor do VO).
4. **Vendas e FK (resolvido).** `sales.customer_id` agora tem a FK `FK_sales_customer` para `customers(id)` com `ON DELETE RESTRICT` (migração `1789080600000`): o banco impede apagar cliente com venda, coerente com o prazo de guarda do registro financeiro. A migração zera o `customer_id` de vendas órfãs (a coluna aceita NULL; a venda e os valores ficam) e a reversão só remove a FK. A exclusão de conta já anonimizava quem tem venda ou carteira; `DeleteCustomerUseCase` (remoção por revendedora) passou a conferir `hasSales` e a manter a linha. Para o `migration:drift`, a linha de base continua sendo só as 3 FKs recriadas (`FK_transfer_items_transfer`, `FK_return_contestations_return`, `FK_return_items_return`): a nova FK está declarada na entidade e não gera drift.
5. **Versão do aceite (resolvido).** `PATCH /me` recebe `consentVersion` (texto curto `[A-Za-z0-9._-]{1,40}`, obrigatório junto do primeiro `acceptTerms: true`) e a grava em `customers.terms_version` (migração `1789080500000`). O site envia `CONSENT_VERSION` (`consent.ts`). A versão aparece só em `GET /me/export` (`consents.terms.version`), não no perfil nem em respostas administrativas (campo interno não enumerável). Aceites anteriores ficam com versão nula. Reenviar `acceptTerms` não troca a versão já gravada; aceitar uma versão nova do texto no futuro exigirá um fluxo próprio. O consentimento de novidades ainda não guarda versão.
6. **Registro permanente.** `[A PREENCHER: onde guardar o registro de incidentes]`.

## 7. Lacunas conhecidas (o código de hoje não resolve)

1. **Logs e CEP/nome (mitigado).** A lista de redact do Pino (`backend/src/shared/infra/logging/redact.config.ts`) agora também cobre `cep`, `name`, `surname`, `address`, `residence`, `lat` e `lng`, além de `cpf`, `email`, `phone`, credenciais e tokens; o filtro de exceções loga só o caminho (sem query string) e, em produção, não devolve a mensagem de erro não-HTTP ao cliente. O redact vale para as chaves listadas até 3 níveis; texto livre em mensagem de log continua fora do alcance dele.
2. **Backups.** Dado apagado permanece nas cópias do RDS por até 7 dias; não há rotina para reaplicar a exclusão após uma restauração.
3. **`phone` anonimizado como `00000000000`.** A coluna `customers.phone` é NOT NULL; o "telefone nulo" do ADR-4c virou esse valor. Várias clientes anonimizadas compartilham o mesmo telefone fictício (não identifica ninguém, mas atrapalha qualquer regra de unicidade ou limpeza por telefone). Corrigir exige migração.
4. **Vendas sem chave estrangeira.** `sales.customer_id` não tem FK para `customers`, então o banco não impede apagar uma cliente com venda: a proteção está só no código (`hasSales` e carteira decidem anonimizar em vez de apagar). Qualquer outro caminho de exclusão ignora isso.
5. **Versão do aceite não é gravada.** O backend guarda só a data (`terms_accepted_at`, `marketing_consent_at`). `CONSENT_VERSION` existe no site mas não chega ao banco: não há como provar qual texto a cliente viu. Exige coluna e campo novo em `PATCH /me`.
6. **Consentimento de novidades sem uso.** O dado é guardado e revogável, mas **não existe envio de novidades** nem lista de supressão própria. O texto de consentimento o declara como opcional e já sairá certo quando o envio existir. O pedido de saída do sandbox do SES declara que não há marketing.
7. **Listas de usuárias (mitigado).** `GET /users`, `/users/page`, `/users/pending` e `GET /users/:id`: a REVENDEDORA lista só a si mesma; a ASSISTENTE vê as demais **sem `residence` e sem e-mail, mas com o telefone** (decisão de 2026-12-05: o suporte precisa ligar para a revendedora; ela só lê usuárias e não aprova cadastros, então não precisa do e-mail). A busca da página dela pode usar nome e telefone, mas ignora o e-mail, e a ordenação por e-mail cai na ordem por nome, para não servirem de oráculo; o próprio registro dela segue completo; o ADMIN vê tudo.
8. **CPF obrigatório para ativar o perfil** (`ACTIVE` exige CEP, CPF e aceite). O H4 deve avaliar se a finalidade justifica coleta obrigatória (minimização, art. 6º III).
9. **Sem expiração por inatividade** de conta confirmada, e a rotina de pedidos (14 dias e 24 meses) está integrada.
10. **Limites de taxa por processo.** Cada processo do backend tem o próprio contador, que zera ao reiniciar. Hoje há um só; vários multiplicariam o limite efetivo.
11. **Exportação sem lista de destinatários.** A cliente não vê para quais revendedoras o nome e o telefone foram.
12. **Vínculo com cliente antiga** (mesmo CPF, e-mail verificado): a cliente passa a ter nome e telefone dela e a linha mantém o id e as carteiras. Quem lançou o cadastro antigo não é avisado. O H4 avalie a base e a transparência.
13. **Interface dos direitos (2.9) ainda não existe**; até lá só há API.
14. **CPF sem prova de titularidade (limitação conhecida).** `PATCH /me` mantém o 409 quando o CPF já está vinculado a outra conta (regra de negócio), o que permite, em tese, confirmar por tentativa e erro se um CPF existe na base. Mitigação atual: o 409 tem mensagem genérica idêntica para todo conflito, e as falhas (409) têm limite próprio de **5 por hora por conta e 20 por dia por IP real** (além do limite geral de tentativas de CPF), com 429 genérico. Não há prova de que quem informa o CPF é o titular. Plano: revisão manual dos vínculos suspeitos pelo suporte e, se a base jurídica exigir, verificação de titularidade (ex.: confirmação por canal já cadastrado).
15. **Cofre de CPF e id da cliente (resolvido).** A cifra agora fica amarrada ao id da cliente: no KMS, `EncryptionContext = {purpose: "preciosas-cpf", customer_id: "<uuid da cliente>"}` (formato `v2k:`); no adaptador local, o mesmo contexto vira AAD do AES-GCM (formato `v2:`). Copiar a cifra para outra linha deixa de decifrar. **Nome da chave de contexto para a política KMS: `customer_id`** (constante `CPF_CONTEXT_CUSTOMER_KEY`), junto de `purpose`. **Compatibilidade:** cifras antigas (`v1:` e `v1k:`, sem `customer_id`) ainda são lidas por um fallback explícito (KMS: contexto só com `purpose`) e são re-cifradas ao serem lidas na exportação; para migrar tudo de uma vez, rodar `npm run cpf:reencrypt` (em produção: `docker compose exec backend npm run prod:cpf:reencrypt`, na instância) e conferir que devolve 0 na segunda execução. **Ordem para o Terraform:** só passar a exigir `customer_id` (`kms:EncryptionContextKeys`) na política **depois** de rodar a re-cifra em produção; enquanto houver `v1k:`, a política só pode exigir `purpose`. Ao criar a cliente nova (`PATCH /me`), o id nasce antes da cifra (`CustomerCpfService.protect(cpf, customerId)`), inclusive no vínculo com a cliente antiga (usa o id da linha existente).

## 8. Checklist de pendências

### Jurídico (portão H4)

- [ ] Revisar e aprovar a política de privacidade, os termos e os textos de consentimento (hoje rascunho com faixa e `noindex`).
- [ ] Confirmar ou trocar as bases legais propostas da seção 2 (em especial CPF, registros técnicos, dados lançados por revendedora).
- [ ] Definir os papéis (controlador, operador, revendedora) e se a revendedora precisa de termo próprio.
- [ ] Base da transferência internacional (art. 33) e conferência dos termos da AWS; situação do ViaCEP.
- [ ] Prazos: resposta ao titular, guarda de registros de venda, 24 meses de pedidos, 30 dias de logs (Marco Civil), 7 dias de contas não confirmadas.
- [ ] Idade mínima do cadastro e tratamento de menores.
- [ ] Foro e cláusulas de consumidor dos Termos.
- [ ] Necessidade do CPF obrigatório.
- [ ] Decisões automatizadas (roteamento): exigir ou não canal de revisão.
- [ ] Modelo de comunicação de incidente à ANPD e aos titulares.
- [ ] Relatório de impacto (RIPD): avaliar se é devido.

### Administração

- [ ] Razão social, CNPJ e endereço do controlador.
- [ ] Nomear o encarregado e publicar o canal do titular (e-mail), com quem atende e em quanto tempo.
- [ ] Data de vigência dos textos.
- [ ] Decidir se haverá envio de novidades (e, se sim, ajustar SES e o pedido de produção).
- [ ] Responsável técnico por incidentes e local do registro.

### Engenharia (fora desta tarefa)

- [x] 2.8: purge de pedidos (14 dias e 24 meses) e `orders` com itens na exportação; a política de privacidade do site já descreve os itens e o preço gravado (a revisar no H4).
- [ ] 2.9: usar `consent.ts`; botões de ver/corrigir, exportar, desmarcar novidades e excluir.
- [x] Redact de `cep` e `name`; FK em `sales.customer_id`; coluna da versão do aceite; `residence` e e-mail em `GET /users` para a assistente (o telefone ela vê, por decisão).
- [ ] `phone` anulável (opcional; o marcador por linha resolve o essencial).
