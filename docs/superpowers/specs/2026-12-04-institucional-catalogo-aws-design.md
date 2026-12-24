# Institucional + catálogo + contas de clientes na AWS — Design

**Data:** 2026-12-04 · **Autor:** Gabriel Aguiar (decisões) com Claude (consolidação) · **Status:** aprovado para execução
**Plano de execução:** `docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.md`
**Estado da execução:** `docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.STATE.md`
**Proposta comercial (Claude Doc, para a família):** https://claude.ai/artifact/EJgSTDPx8E8qGsdQNXLxUC

> Este documento é a fonte de verdade das **decisões e do desenho**. O plano diz **como e em que ordem** construir. Se os dois divergirem, vale este; registre a divergência na seção "Registro de decisões" do `STATE.md`.

## 1. Contexto e objetivo

O Luxis é o sistema interno de estoque e vendas de semijoias com revendedoras da empresa da mãe e da tia do Gabriel. Hoje só é usado para cadastro e testes: **ainda não há dados reais nem uso diário**, e o estoque ainda será cadastrado pelas donas (elas serão instruídas a fazer do jeito certo). Por isso **não existe problema de migração de dados**.

Elas pediram duas coisas que devem se reforçar mutuamente:

1. um **site institucional** para conhecerem a marca;
2. um **catálogo online** das peças, alimentado pela área administrativa do Luxis.

O catálogo funciona como prospecção regional: a cliente cria uma conta, escolhe a peça e é levada, via `wa.me`, ao WhatsApp da **revendedora mais próxima que tem a peça**; sem ninguém no raio `r`, ao contato da administração.

A marca pública é a do Instagram delas, https://www.instagram.com/preciosastt_semijoias/ (elas autorizaram o uso das fotos e da identidade). "Luxis" continua sendo o nome do sistema interno. **Confirmar o nome público da marca lendo o perfil** e mantê-lo numa única constante (`site/src/config/brand.ts`).

## 2. Registro de decisões consolidadas

| # | Decisão | Origem |
|---|---|---|
| D1 | Institucional e catálogo no mesmo produto, com sinergia (destaques do catálogo na home; CTA "Seja revendedora" para o cadastro que já existe). O catálogo é **alimentado pelo admin**. | Gabriel, 2026-12-04 |
| D2 | **Opção A**: catálogo + WhatsApp da revendedora mais próxima com a peça, fallback na administração. **Opção B** (e-commerce com pagamento, frete, entrega, nota fiscal) fica para o futuro, junto com o aplicativo. | Gabriel, 2026-12-04 |
| D3 | A cliente tem **conta com login desde o início** (para o futuro app e para descontos/novidades). Dados: e-mail, CPF, CEP, nome, telefone. **CPF é chave única/índice.** | Gabriel, 2026-12-04 |
| D4 | **Clientela compartilhada**: a cliente deixa de ser exclusiva de uma revendedora; fica o **rastro do lead** entre cliente e revendedora para levantar dados. | Gabriel, 2026-12-04 |
| D5 | **Privacidade da revendedora**: o endereço dela nunca aparece; a cliente vê, no máximo, a região. | Gabriel, 2026-12-04 |
| D6 | **Registro de lead** para cada pedido de contato. | Gabriel, 2026-12-04 |
| D7 | Migrar para a **AWS** tudo o que for migrável. Cloudinary fica (mover custa mais do que economiza) e entra só se sobrar tempo. | Gabriel, 2026-12-04 |
| D8 | **Amazon Cognito** para as clientes (user pool próprio). Admin e revendedoras continuam na autenticação atual (JWT próprio). | Gabriel, 2026-12-04 |
| D9 | **Sem mensalidade de manutenção.** Os custos de nuvem são pagos pelas donas, numa conta AWS da empresa; Gabriel mantém. | Gabriel, 2026-12-04 |
| D10 | Desenvolvimento por **agentes** (orquestrador Opus 5.5, subagentes Sonnet 5.5 e Haiku 5.5), numa **branch de integração** do repositório, com total liberdade. | Gabriel, 2026-12-04 |
| D11 | Institucional com **lorem ipsum** onde faltar texto; fotos e identidade vêm do Instagram. | Gabriel, 2026-12-04 |
| D12 | Fase 3 (loja completa + app) **constatada** neste documento, não implementada. | Gabriel, 2026-12-04 |
| D13 | **Modo teste no plano gratuito da AWS:** não estourar o free tier; o que exigir plano pago ou criação de orçamento é preparado ao redor, **sem ativar**, e a ativação fica descrita no plano (seção 6.1) para uma sessão futura. | Gabriel, 2026-12-04 |

### Defaults do arquiteto (revisáveis: registre no `STATE.md` se mudar)

| # | Default | Por quê |
|---|---|---|
| A1 | **Terceiro workspace `site/`** (Next.js, Tailwind) para a parte pública, separado do `frontend/` administrativo. | O `frontend/` carrega recharts, exceljs e react-pdf; o site público precisa ser leve e rápido (SEO, celular). Também isola a superfície pública do painel. |
| A2 | **Topologia AWS "A"**: ECS Fargate (ARM) atrás de ALB, RDS PostgreSQL privado, sem NAT. Detalhes e custo na seção 4. | App Runner com banco privado exige NAT (US$ 30+/mês) para qualquer saída à internet. Esta topologia evita o NAT e escala para a Fase 3. |
| A3 | **Autenticação da cliente via BFF**: o backend expõe `/public/v1/auth/*`, chama o Cognito e grava cookie httpOnly (e aceita Bearer para o app futuro). | Tokens fora do JavaScript; o mesmo contrato serve ao app. |
| A4 | O site fala com o backend por **route handlers do próprio Next** (proxy same-origin), como o `frontend/` já faz em `app/api/backend`. | Sem CORS e sem cookie cross-site. |
| A5 | API pública sob **`/public/v1/*`**, com tag OpenAPI `public` e cliente gerado só para ela. | Versionada desde o início; o app reaproveita. |
| A6 | Distância por **Haversine em SQL** com pré-filtro de caixa envolvente; sem PostGIS. | Dezenas de revendedoras; PostGIS seria custo sem benefício. |
| A7 | CPF: **hash cego** (HMAC-SHA256) para unicidade e busca, **cifra** (KMS) para uso futuro, **máscara** para exibir. Nenhum endpoint decifra na Fase 2, exceto a exportação dos dados da própria cliente. | Atende a decisão D3 minimizando o estrago de um vazamento. |
| A8 | Geocodificação por **CEP** atrás de uma porta (`GeocodingPort`): ViaCEP + Amazon Location em produção, tabela fixa em dev/teste. Coordenadas **grosseiras** (centroide do CEP). | Basta para raio de dezenas de km e protege a casa da revendedora. |

## 3. Escopo por fase

Estimativas **humanas** da proposta (R$ 75/h cheio, 40% de desconto de família): servem de referência de tamanho, não de prazo do agente.

| Fase | Entrega | Horas | Valor para elas |
|---|---|---|---|
| 0. Base na nuvem (AWS) | Terraform, ECS+ALB, RDS, Amplify, SES, Cognito, Route 53, CI/CD, alertas | 30 | R$ 1.350 |
| 1. Institucional e catálogo | Site da marca, catálogo público, publicação pelo admin, WhatsApp da administração | 55 | R$ 2.475 |
| 2. Contas, carteira e leads | Login da cliente (Cognito), carteira compartilhada, lead, roteamento por proximidade, LGPD | 110 | R$ 4.950 |
| **Total 0 a 2** | | **195** | **R$ 8.775** |
| 3. Loja completa e app (futura) | Ver seção 11 | a orçar | a orçar |

## 4. Arquitetura alvo

```mermaid
flowchart LR
  subgraph Internet
    C[Cliente / visitante]
    R[Revendedora / admin]
  end
  C --> SITE[site/ Next.js · Amplify · apex + www]
  R --> APP[frontend/ Next.js · Amplify · app.dominio]
  SITE -->|proxy same-origin| API
  APP -->|proxy same-origin| API
  subgraph AWS
    API[ALB https · api.dominio] --> ECS[ECS Fargate · backend NestJS]
    ECS --> RDS[(RDS PostgreSQL 16 · privado)]
    ECS --> COG[Cognito · user pool de clientes]
    ECS --> SES[SES · e-mails]
    ECS --> KMS[KMS · cifra do CPF]
    ECS --> LOC[Amazon Location · geocodificação por CEP]
    ECS --> SSM[SSM Parameter Store · segredos]
  end
  ECS --> CLD[Cloudinary · imagens]
  C -. wa.me .-> WA[WhatsApp da revendedora]
```

### 4.1 Topologia AWS "A" (perfil `standard`, produção)

- **Rede:** VPC com 2 subnets públicas (ALB e tarefas Fargate com IP público, ingress só do ALB) e 2 privadas (RDS). **Sem NAT.**
- **Backend:** ECR + ECS Fargate ARM64 (0,5 vCPU / 1 GB, mínimo 1, máximo 2 tarefas), ALB com certificado ACM, health check em `GET /health`. Migrações rodam numa **tarefa avulsa** (`run-task`) antes de trocar o serviço, nunca no boot do contêiner.
- **Banco:** RDS PostgreSQL 16 `db.t4g.micro`, 20 GB gp3, privado, backup de 7 dias, proteção contra exclusão, SSL obrigatório, senha gerenciada pelo RDS no Secrets Manager.
- **Front-ends:** dois apps no Amplify Hosting (SSR). **Risco R1:** confirmar suporte a Next 16/Node 26; se não houver, rodar `site/` e `frontend/` como contêineres no mesmo cluster ECS, com regras por host no ALB (custo extra de US$ 15–25/mês).
- **E-mail:** SES com identidade de domínio e DKIM. Sair do sandbox exige pedido de produção à AWS (gate humano; enquanto isso, o Cognito envia com o remetente padrão dele).
- **Cognito:** um user pool só de clientes. **O esquema é praticamente imutável depois de criado** (atributos padrão, login por e-mail sem diferenciar maiúsculas, MFA opcional, proteção contra exclusão). Decidir com cuidado e registrar no `STATE.md`.
- **DNS:** Route 53 (`<dominio>` e `www` → site, `app.` → painel, `api.` → ALB). Sem domínio comprado, a Fase 0 usa os domínios padrão e deixa o módulo pronto.
- **Observabilidade e custo:** CloudWatch (logs 30 dias, alarmes de 5xx, CPU, hosts não saudáveis e disco do RDS) → SNS; **AWS Budgets** com alertas em 50/80/100% e previsão (limite inicial US$ 90).
- **Segredos:** SSM Parameter Store (SecureString) e Secrets Manager apenas onde a AWS já o usa (senha do RDS). **Nada de chave de acesso de longa duração no GitHub:** o CI usa OIDC.
- **Estado do Terraform:** bucket S3 com versionamento, criptografia KMS e trava nativa; **nunca** versionar `tfstate` nem `*.tfvars` (o repositório é **público**).

### 4.2 Custo mensal do perfil `standard` (estimativa de memória; validar com `infracost` e a calculadora da AWS na tarefa 0.13)

| Item | US$/mês |
|---|---|
| ALB (hora + LCU + 2 IPv4 públicos) | 25–30 |
| Fargate 0,5 vCPU / 1 GB + IPv4 público | 16–20 |
| RDS `db.t4g.micro` + 20 GB | 14–16 |
| Amplify (2 apps, baixo tráfego) | 5–10 |
| CloudWatch, Route 53, KMS, S3, SES, ECR | 5–8 |
| **Total** | **≈ 65–85 (R$ 360–490)** |

> **Correção do que foi dito antes na conversa:** a estimativa de R$ 200–320/mês omitia o custo de rede. O valor correto desta topologia é o da tabela acima. O doc da proposta foi ajustado.

**Validação da 0.13 (2026-12-05).** O `infracost` não está autenticado (sem chave), então o cálculo abaixo usa os preços de tabela de `us-east-2` conhecidos (730 h/mês, IPv4 público US$ 0,005/h, Fargate ARM US$ 0,03238/vCPU-h e US$ 0,00356/GB-h, RDS `db.t4g.micro` US$ 0,016/h, gp3 US$ 0,115/GB) e deve ser reconferido com `infracost` autenticado ou na calculadora da AWS antes de ativar:

| Item | `frontend_hosting = "ecs"` (padrão) | `"amplify"` |
|---|---|---|
| ALB (hora + LCU leve + 2 IPv4) | ≈ 29 | ≈ 29 |
| Backend Fargate 0,5 vCPU/1 GB + IPv4 | ≈ 18 | ≈ 18 |
| 2 front-ends Fargate 0,25 vCPU/0,5 GB + IPv4 | ≈ 22 | — |
| Amplify (2 apps, baixo tráfego) | — | ≈ 5–10 |
| RDS `db.t4g.micro` + 20 GB gp3 | ≈ 14 | ≈ 14 |
| CloudWatch, Route 53, KMS, S3, SES, ECR | ≈ 5–8 | ≈ 5–8 |
| **Total** | **≈ 88–92 (na borda do teto de US$ 90)** | **≈ 72–80** |

Leitura: com os front-ends em ECS (padrão, por causa do R1) o `standard` fica **no limite** do teto; com Amplify (se o Node 26 for confirmado) sobra folga. O perfil `free` custa ≈ US$ 0 (nada pago foi criado: conferido na conta, sem VPC, RDS, ECS, ALB ou NAT). Alternativas se o valor real passar de US$ 90: confirmar o Amplify (R1), reduzir os front-ends para 1 tarefa compartilhada, ou a variante enxuta abaixo.

**Portão de custo:** se o `infracost` passar de **US$ 90/mês**, implementar a variante **enxuta** (uma instância EC2 `t4g.small` com Docker + Caddy para TLS, mais RDS; sem ALB): ≈ US$ 40–55/mês, um único ponto de falha, recuperável pelo Terraform e pelo backup do RDS. Registrar a troca no `STATE.md`.

### 4.3 Perfis de implantação: `free` (teste) e `standard` (produção)

Por D13, o Terraform tem o perfil **`free`** (padrão): só cria estado remoto, papéis do GitHub, Cognito, identidades do SES, repositório ECR, grupos de log e parâmetros SSM, com custo esperado ≈ US$ 0. Backend, Postgres e os dois sites rodam **localmente**. O perfil **`standard`** é a topologia das seções 4.1 e 4.2; fica escrito e validado, mas **não é aplicado** até o Gabriel fazer o upgrade do plano e seguir o roteiro do plano (seção 6.1). Em `free` não há chave KMS própria (cobrada): o cofre do CPF usa AES-GCM com chave em parâmetro SSM; `standard` usa o KMS.

## 5. Modelo de dados (novas estruturas)

Convenções do repositório: entidades de domínio em `modules/<ctx>/domain`, persistência em `shared/infra/persistence/typeorm/<ctx>`, migrações em `shared/infra/database/migrations` (prefixo numérico crescente, maior que `1789079100000`), nomes de coluna em snake_case.

**`product_models` (alterar):** `slug` (único, gerado do nome), `published_at` (nulo = não publicado), `is_featured` (bool), `sort_order` (int).

**`product_model_images` (nova):** `id`, `product_model_id` (FK, cascade), `url`, `alt`, `position`. Migração copia o `photo_url` atual para a posição 0.

**`site_settings` (nova, linha única):** `admin_whatsapp`, `radius_km` (padrão 30), `tie_band_km` (padrão 1), `instagram_url`, `business_name`.

**`customers` (alterar):** `email` (citext, único, nulo para clientes antigas), `cpf_hash` (único parcial onde não nulo), `cpf_cipher`, `cpf_mask`, `cep`, `lat`, `lng` (grosseiras), `cognito_sub` (único, nulo), `marketing_consent` + `marketing_consent_at`, `terms_accepted_at`, `status`. Mantém `name` e `phone`.

**`users` (alterar, revendedoras):** `leads_opt_in` (bool, padrão falso), `lat`, `lng` (derivadas do CEP da residência; o admin pode corrigir), `last_lead_at`.

**`leads` (nova):** `id`, `code` (curto, para constar na mensagem do WhatsApp), `customer_id`, `product_model_id`, `reseller_id` (nulo = administração), `assigned_by` (`NEAREST` | `ROUND_ROBIN` | `FALLBACK_ADMIN`), `distance_km`, `status` (`NEW` | `CONTACTED` | `SOLD` | `LOST` | `EXPIRED`), `wa_opened_at`, `created_at`, `updated_at`. Índices por `reseller_id + status`, `customer_id`, `created_at`.

**`customer_portfolio_customers` (existente):** a chave primária `(portfolio_id, customer_id)` **já permite** N:N. A exclusividade está nas **regras** (handlers `customer-created` e `customer-transferred`, caso de uso `transfer-customer`), não no esquema. A Fase 2 relaxa essas regras e revisa os KPIs que supunham exclusividade.

## 6. API pública (`/public/v1`, tag `public`)

| Método e rota | Auth | Descrição |
|---|---|---|
| `GET /catalog` | nenhuma | Modelos publicados com disponibilidade, filtros `category`, `q`, paginação. |
| `GET /catalog/featured` | nenhuma | Destaques para a home. |
| `GET /catalog/:slug` | nenhuma | Página da peça. |
| `GET /categories` | nenhuma | Categorias que têm modelo publicado. |
| `GET /site-settings` | nenhuma | Dados públicos (WhatsApp da administração, Instagram, nome). |
| `POST /auth/sign-up`, `/auth/confirm`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password` | nenhuma, com limite próprio | BFF do Cognito. Respostas genéricas (sem revelar se o e-mail existe). |
| `GET/PATCH /me` | cliente | Completar e editar perfil (CPF, CEP, telefone, consentimento). |
| `GET /me/export`, `DELETE /me` | cliente | LGPD: exportar e apagar os próprios dados. |
| `POST /leads` | cliente | Cria o lead, roda o roteamento e devolve a URL `wa.me`. Idempotente por cliente + modelo em 10 minutos. |

**A resposta pública nunca contém:** número de série, custo, quantidade em estoque, dono da peça, endereço, coordenadas, CPF ou dados de outra cliente. Existe teste de vazamento para isso. **Exceção (2026-12-23):** o link de catálogo da revendedora (`/r/<código>`) mostra o primeiro nome dela e quais peças estão com ela, porque ela mesma o ativa; os demais itens da lista continuam fora (ver `2026-12-23-catalogo-da-revendedora-design.md`).

Rotas autenticadas novas (internas): `GET /leads/my`, `PATCH /leads/:id/status` (revendedora); `GET /leads/page` e KPIs (admin); configurações do site (admin).

## 7. Fluxos

### 7.1 Cadastro da cliente

1. `sign-up` (e-mail e senha) → Cognito envia o código por e-mail.
2. `confirm` (código) → sessão iniciada.
3. `PATCH /me` com nome, telefone, CEP, CPF e consentimentos (termos obrigatório; novidades opcional). CPF duplicado → resposta genérica, com limite de tentativas.
4. O backend geocodifica o CEP (coordenadas grosseiras) e cria ou vincula o `Customer` pelo `cognito_sub`. Se houver cliente antiga sem conta com o mesmo CPF, vincular **só depois do e-mail verificado**.
5. Contas não confirmadas há mais de 7 dias são removidas por uma rotina.

### 7.2 Lead e roteamento

1. A cliente logada clica em "Quero esta peça" → `POST /leads { modelId }`.
2. **Candidatas:** revendedoras `ACTIVE`, com `leads_opt_in`, com ao menos uma unidade do modelo em estoque dela (`ASSIGNED`, não vendida), dentro de `radius_km` da cliente.
3. **Escolha:** a mais próxima. Empate na faixa `tie_band_km` → quem recebeu lead há mais tempo (`last_lead_at`).
4. **Sem candidata:** administração (`FALLBACK_ADMIN`), usando `admin_whatsapp`.
5. Cria o lead, atualiza `last_lead_at`, devolve `https://wa.me/55…?text=…` com o nome da peça e o código do lead.
6. A revendedora vê o lead em "Meus contatos" e marca o andamento. A primeira venda para aquela cliente a inclui na carteira da revendedora.

## 8. Segurança, privacidade e LGPD

- **Minimização:** sem endereço completo na Fase 2; CEP e coordenadas grosseiras bastam. CPF só cifrado, com hash e máscara.
- **Revendedora:** endereço e coordenadas jamais saem em endpoint público. Opt-in explícito para receber leads.
- **Cliente:** cada revendedora vê **só** as clientes da própria carteira; o admin vê todas, com CPF mascarado. Nenhuma revendedora vê CPF.
- **Enumeração:** `sign-up` e `forgot-password` respondem igual existindo ou não a conta; mensagens genéricas em conflito de CPF.
- **Cookies:** `httpOnly`, `secure`, `sameSite=lax`, nome próprio; POSTs autenticados por cookie conferem `Origin`. Limites de taxa mais estritos nas rotas de autenticação.
- **Logs:** o Pino omite `cpf`, `email`, `phone`, `authorization`, `cookie`.
- **Direitos do titular:** exportar e apagar a conta; consentimento de marketing com data; rotina de retenção (contas não confirmadas, leads antigos com prazo definido na política).
- **Textos legais** (política de privacidade, termos, canal do encarregado): estrutura e rascunho pelo agente, **marcados como pendentes de revisão jurídica**. O agente não os apresenta como aconselhamento legal.
- **Repositório público:** nada de segredo, `tfstate`, `*.tfvars`, ID de conta além do necessário, nem dado pessoal em fixtures.

## 9. Qualidade e desempenho

- **Site (celular, 4G simulado):** LCP < 2,5 s, CLS < 0,1, Lighthouse ≥ 90 em desempenho, acessibilidade e SEO. Páginas do catálogo com ISR (revalidação de 60 s).
- **Backend:** rotas públicas com cache (`cache-manager` + `Cache-Control`) e throttling; nenhuma rota pública baixa lista inteira (convenção que a branch `main` acabou de adotar).
- **Cobertura:** testes unitários para regras novas (roteamento, CPF, vazamento, permissões entre revendedoras) e um fluxo ponta a ponta no ambiente local.
- **Mobile primeiro:** a parte das revendedoras precisa funcionar muito bem no celular (390 px); estender `npm run dev:mobile-check` ao `site/`.
- **Acessibilidade:** contraste AA, foco visível, `alt` em toda imagem, formulários rotulados.

## 10. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| R1. Amplify sem suporte a Next 16/Node 26 | Verificar na tarefa 0.5; plano B: contêineres no ECS atrás do ALB (+US$ 15–25/mês). |
| R2. Custo acima do esperado para as donas | Portão de US$ 90 com `infracost`; variante enxuta documentada; alerta no Budgets. |
| R3. Esquema do Cognito é imutável | Desenho revisado pelo orquestrador antes de aplicar; `prevent_destroy`. |
| R4. SES em sandbox | Gate humano (pedido de produção); fallback: e-mail padrão do Cognito. |
| R5. Instagram bloqueia coleta sem login | Tentar o navegador (Claude in Chrome) com a sessão do Gabriel; sem acesso, placeholders neutros e lista `BRAND-PENDING.md`. **Nunca contornar bloqueio.** |
| R6. Estoque sem foto no catálogo | Relatório no admin de modelos publicados sem foto ou sem estoque; catálogo só mostra modelo com estoque e foto. |
| R7. Vazamento de dado pelo catálogo público | DTO público explícito + teste de vazamento. |
| R8. Falsa sensação de venda (lead ≠ venda) | O lead é métrica de interesse; a venda continua lançada pela revendedora no Luxis. |
| R9. CPF como chave única vira alvo de abuso | Hash cego, limite de tentativas, resposta genérica, logs sem PII. |
| R10. Repositório público | Regras da seção 8; verificação de segredos antes de cada push. |

## 11. Fase 3 (futura): loja completa e aplicativo — constatada, não implementada

**Fora do escopo desta execução.** Registrada para que as Fases 0 a 2 deixem os encaixes prontos.

- **Conteúdo:** carrinho, pagamento (Pix e cartão: Mercado Pago ou Pagar.me), frete e envio (Melhor Envio), pedido que vira venda e baixa o estoque com reserva e expiração, estornos e trocas, direito de arrependimento de 7 dias (CDC), nota fiscal (emissor como Focus NFe ou eNotas), cupons e descontos, e-mails transacionais, aplicativo da marca.
- **Pré-requisitos de negócio:** conversa com o contador (regime, inscrição, nota fiscal; o limite do MEI pesa), política logística (quem embala e despacha, a partir de qual estoque), **regra de comissão** quando o site vende no estoque central em concorrência com as revendedoras, política de troca.
- **Encaixes que as fases anteriores devem deixar:**
  - API versionada (`/public/v1`) e cliente gerado por OpenAPI.
  - Autenticação por token no Cognito, reaproveitável pelo app.
  - Consentimento de marketing e CPF cifrado já no cadastro.
  - Topologia AWS que comporta filas e réplicas (ECS + RDS).
  - Cliente com e-mail verificado.
- **Estimativa de referência:** 130–250 h, a orçar só depois de a Fase 2 mostrar demanda.

## 12. Fora de escopo (Fases 0 a 2)

Pagamento online, frete, nota fiscal, carrinho, cupons e newsletters (só o consentimento é guardado), aplicativo, mover o Cloudinary, produção de logo/identidade nova, anúncios e conteúdo de Instagram, revisão jurídica.

## 13. Pontos em aberto (não bloqueiam a execução)

- Nome público final da marca e domínio.
- Raio padrão `r` (default 30 km) e política de rodízio.
- Número de WhatsApp da administração (usar placeholder `5500000000000` até receber).
- Texto, fotos finais e depoimentos (lorem ipsum e imagens do Instagram até lá).
- Prazo de retenção dos leads (default 24 meses, a validar com a revisão jurídica).
- Confirmação das donas sobre a clientela compartilhada (decisão do Gabriel registrada em D4).
- Quando o Gabriel fizer o upgrade do plano e ativar o perfil `standard` (roteiro no plano, seção 6.1).


## Estado de implementação (2026-12-05)
Fases 0, 1 e 2 integradas na branch `feat/institucional-catalogo-aws` (tags `fase-0-pronta`, `fase-1-pronta`, `fase-2-pronta`). A decisão A7 vale com a exceção da exportação da própria cliente; o roteamento, a retenção e a carteira estão nos ADRs do `STATE.md`. Relatório e pendências: `../plans/2026-12-04-institucional-catalogo-aws.RELATORIO.md`.
