# Produção numa instância única e fotos sem processamento no servidor

**Data:** 2026-12-22 · **Tamanho:** projeto (infraestrutura, deploy, backend, painel e site)

Substitui a topologia do perfil `standard` da spec `2026-12-04-institucional-catalogo-aws-design.md`
(seções 4.1 e 4.2). O perfil `free`, já aplicado, continua como está, salvo o que este documento disser.

## Intenção

Colocar o sistema no ar para uma loja pequena gastando menos da metade do que custaria o desenho atual,
sem perder backup gerenciado do banco nem acesso à AWS por papel IAM. As donas pagam a conta da nuvem;
a manutenção é de uma pessoa só.

Medições e preços de 2026-12-22 (`us-east-2`, 730 h/mês, câmbio R$ 5,667):

| Topologia | US$/mês de tabela | R$/mês com impostos |
|---|---|---|
| Atual do Terraform (ECS Fargate + ALB + RDS) | ≈ 80 | ≈ 515 |
| Esta (EC2 + RDS) | ≈ 34 | ≈ 217 |

Impostos: AWS Brasil, PIS/COFINS 9,25% e ISS 2,9%, calculados "por dentro" (+13,8%, inferência a conferir
na primeira fatura). A CBS passa a substituir PIS/COFINS em 2027; o efeito na fatura não foi confirmado.

Ensaio local (mesmas imagens de produção, teto de 1.750 MB e 2 CPUs, banco fora): pico de cerca de 1 GB,
319 de 319 respostas certas. Com teto de 750 MB (equivalente a 1 GB de instância) o processo do site foi
derrubado por falta de memória. Os tempos do ensaio não representam a AWS.

## Objetivos

1. Backend, painel e site no ar, com HTTPS, em uma instância `t4g.small`, com RDS PostgreSQL privado.
2. Nenhum redimensionamento de imagem no servidor; fotos entregues direto pelo CloudFront.
3. Todos os e-mails (verificação e senha de cliente, redefinição de senha do painel) saindo pelo SES.
4. Deploy por GitHub Actions, sem chave de longa duração e sem construir imagem na instância.
5. Roteiro que leve de uma conta no perfil `free` ao sistema no ar, com o primeiro administrador criado.

## Fora do escopo

- Migração de dados: não há dado a migrar (o banco de produção nasce vazio, só com as migrações).
- Alta disponibilidade, deploy sem queda, autoscaling, WAF.
- Caixa de entrada de e-mail no domínio (o SES só envia).
- `GET /batches` (8,2 MB com os dados de dev) não tinha uso no painel, que já pagina por `/batches/page`; a rota foi removida depois.
- Loja com pagamento e aplicativo (Fase 3).

**Seria um fracasso, mesmo funcionando:** passar de US$ 45/mês; um reinício da instância exigir ação
manual; perder o banco ou as fotos por uma falha da instância; o site ou o painel conseguirem usar a
chave do CPF.

## Restrições

- Conta AWS do cadastro novo, presa a `us-east-2`; `sa-east-1` é negada por política da organização.
- Plano da conta `FREE`, com US$ 100 de crédito. Ele encerra em 2027-06-04 ou quando o crédito acabar, e a
  conta é fechada se não houver upgrade. O upgrade é decisão manual.
- Repositório público: nenhum segredo, ID de conta, `*.tfstate` ou `*.tfvars`.
- `apply` que gera custo, compra de domínio e upgrade do plano só com ordem expressa do responsável.
- Node ≥ 26.8.2.

## Caminhos considerados

### Onde rodar

| Caminho | Troca | Decisão |
|---|---|---|
| ECS Fargate + ALB + RDS (atual) | Gerenciado e com deploy sem queda; ≈ US$ 80, quase metade em ALB e IPv4 | Não |
| Uma tarefa Fargate com os três contêineres | ≈ US$ 58; ainda paga ALB | Não |
| **EC2 `t4g.small` + RDS** | ≈ US$ 34; máquina única, sistema operacional por nossa conta | **Escolhido** |
| Tudo na EC2, Postgres inclusive | ≈ US$ 20; backup do banco por nossa conta | Não |
| Lightsail, VPS ou Render | Barato, mas exige chaves fixas para S3, KMS e Cognito | Não |

### Otimização de fotos

Hoje o site redimensiona cada foto na própria máquina (`/_next/image`): o processo foi de 55 MB para
555 MB no ensaio, e a foto sai da instância em vez do CloudFront.

| Caminho | Troca | Decisão |
|---|---|---|
| **Gerar os tamanhos no envio, pelo navegador do painel** | Muda painel, backend e site; servidor não processa imagem | **Escolhido** |
| Desligar a otimização | Uma linha; o celular baixa a foto grande em cada item | Não |
| Redimensionar sob demanda (Lambda) | Qualquer tamanho; mais infraestrutura | Não |

## Desenho

### Fotos

- Cada foto enviada gera três objetos: o original reduzido (lado maior até **1600 px**; **2400 px** para
  imagens de campanha), `<uuid>-medium.jpg` (**960 px**) e `<uuid>-thumb.jpg` (**480 px**).
- As variantes são **JPEG**, e não WebP como a miniatura de hoje: o Safari não gera WebP no navegador, e um
  envio pelo iPhone falharia. A política de envio, a regra de nomes e as listagens do painel mudam junto.
  Não há miniatura em produção para converter.
- A redução passa para dentro de `frontend/src/hooks/use-media-upload.ts`, para valer em **todos** os
  envios. Hoje só `model-dialog.tsx` e `catalog-dialog.tsx` reduzem; o painel de lote e as campanhas
  enviam o original, de até 10 MB.
- A política de envio (`media.service.ts`) passa a devolver também o POST da variante média, e a exclusão
  apaga os três objetos.
- As variantes deixam de ser opcionais: se uma falhar, o envio falha com mensagem. O site depende delas.
- Os objetos sobem com `Cache-Control: public, max-age=31536000, immutable` (as chaves são UUID).
- O site usa um *loader* próprio do `next/image` (`images.loader: 'custom'`): URL de mídia do sistema
  (`/(product-models|campaigns)/<uuid>.(jpg|png|webp)`) vira `-thumb.jpg`, `-medium.jpg` ou o original
  conforme a largura pedida. Os cortes são a largura real da variante: 480 e 960 px nas campanhas
  (paisagem), 360 e 720 px nos produtos (3:4). Qualquer outra URL (arquivos de `public/`, imagens de
  exemplo) passa sem mudança. O foco da foto (`object-position`) continua igual.
- CloudFront passa de `PriceClass_100` para `PriceClass_All` (a classe atual não inclui a América do Sul).
- Sem script de recuperação de fotos antigas: não existe foto em produção.

### Máquina

- `t4g.small`, Amazon Linux 2023 ARM64, 30 GB gp3 cifrado, **2 GB de swap**, Elastic IP.
- Entrada só nas portas 80 e 443. Sem SSH; acesso por Systems Manager.
- Docker Compose com quatro contêineres: Caddy (TLS por Let's Encrypt, volume persistente para os
  certificados), backend, painel e site. Todos com reinício automático; a pilha sobe sozinha no boot.
- Hosts: `api.<domínio>`, `app.<domínio>`, `<domínio>` e `www.<domínio>`. Sem domínio não há ativação.
- O site fala com a API pela rede interna do Compose, com o `SITE_PROXY_SECRET`. `TRUST_PROXY_HOPS=1`.
- Segredos saem do SSM no boot e no deploy, para um arquivo legível só pelo root, em memória (tmpfs).
- IMDSv2 obrigatório, limite de saltos 2. **Só o backend alcança os metadados da instância**: Caddy, painel
  e site ficam numa rede com bloqueio na cadeia `DOCKER-USER`. Há um teste do roteiro que prova o bloqueio.
- Atualizações de segurança do sistema instaladas semanalmente, com reinício em horário de pouco uso.
- Recuperação automática da instância ligada.

### Banco

- RDS PostgreSQL 16, `db.t4g.micro`, 20 GB gp3, privado, TLS obrigatório, backup de 7 dias,
  `deletion_protection` e `prevent_destroy` como hoje.
- **Sem senha gerenciada pelo RDS.** Ela gira a cada 7 dias e o backend só a lê ao subir, o que derrubaria
  as conexões novas. A senha passa a ser gerada pelo Terraform e guardada em SSM SecureString.
- O grupo de log do Postgres no CloudWatch ganha retenção de 30 dias.

### E-mail

- Cognito envia pelo SES (hoje `ses_from_identity_arn = ""` em qualquer perfil, o que limita a 50 e-mails
  por dia e usa o remetente padrão).
- Backend ganha `EMAIL_RESET_PASSWORD_URL=https://app.<domínio>/reset-password`.
- Sair do modo de teste do SES é um pedido manual no console, feito antes de abrir para clientes.

### Terraform

- O perfil `standard` passa a criar: rede (sem sub-rede nova paga), instância e papel IAM, Elastic IP, RDS,
  chave KMS do CPF (com a mesma política de `EncryptionContext`), índice do Location, DNS e alarmes.
- Saem os módulos `backend` (ECS e ALB) e `frontends` (ECS e Amplify). Como o `standard` nunca foi
  aplicado, não há estado a mover.
- Os três repositórios ECR ficam no módulo `base`.
- A política de mídia se anexa ao papel da instância.
- Alarmes: falha de verificação de status, CPU, memória e disco da instância, disco e conexões do RDS.
  Orçamentos: medem o gasto sem o crédito; há um de US$ 45 (o teto) e o de US$ 20 vale só no `free`.
- Verificação externa de disponibilidade: workflow agendado no GitHub Actions que chama o `/health` e o
  site, e avisa por falha do job. Fica fora do Terraform porque o health check do Route 53 publica métricas
  só em `us-east-1`, onde a conta pode não permitir o alarme. O GitHub desliga agendamentos de repositório
  público após 60 dias sem atividade.
- `terraform test`, `checkov` 3.4.15, `tflint` e a guarda do free tier continuam passando.

### Deploy e marca

- **A infraestrutura é aplicada a partir do repositório `luxis`** (nomes `luxis-*`, como o que já existe na
  conta). No repositório da marca, o rebrand troca `luxis` por `preciosas` também dentro de `infra/`, então
  o Terraform não é aplicado de lá.
- **As imagens de produção são construídas no repositório da marca** (`Preciosas-Semijoias/luxis`) e
  enviadas aos repositórios ECR `luxis-*`. O papel OIDC passa a confiar nesse repositório, só na `main`.
- Um workflow substitui os dois atuais: constrói as três imagens ARM64, envia ao ECR com a tag do commit,
  pede à instância (Systems Manager Run Command) para baixar, rodar a migração, subir e conferir
  `/health`; se falhar, volta à tag anterior. Nasce desativado, como os atuais.
- **Gatilho do deploy: só disparo manual** (`workflow_dispatch`), nunca por push nem pela sincronização
  diária. Cada deploy roda migração em produção, e assim há alguém olhando.
- Workflows não são sincronizados automaticamente para o repositório da marca; entram lá por PR.
- A queda de alguns segundos a cada deploy é aceita.

### Roteiro de ativação

`docs/AWS-ATIVACAO.md` e `docs/OPERATIONS.md` são reescritos para esta topologia: orçamentos, domínio,
SES, upgrade do plano, `apply`, primeiro deploy, criação do primeiro administrador (execução avulsa de
`superuser.bootstrap.js` com as variáveis `SUPERUSER_*`, sem gravar a senha), restauração do banco e
recriação da instância do zero.

## Como saber que ficou pronto

- Testes unitários do *loader* e do envio (três objetos, falha de variante, exclusão).
- Ensaio local versionado em `dev/`: os quatro contêineres sob 1.750 MB, carga de loja e painel juntos,
  sem estouro de memória, e nenhuma chamada a `/_next/image`.
- `terraform test` cobrindo os dois perfis.
- Depois do `apply` (manual): `/health` 200 nos domínios, cadastro de cliente com e-mail recebido, foto
  enviada pelo painel aparecendo no site a partir do CloudFront, contêiner do site sem acesso aos
  metadados.

## Decisões deixadas a quem constrói

Nomes dos módulos Terraform, forma do script de boot, biblioteca de redução de imagem (a
`browser-image-compression` já está no projeto), runner do GitHub (ARM nativo ou emulado) e formato do
arquivo Compose.

## Não verificado

- Nada foi aplicado na AWS além do perfil `free`.
- Se a conta permite SSM Run Command.
- Chamadas reais a S3, Cognito, KMS, SES e Location.
- Comportamento do ensaio por dias seguidos (vazamento de memória não apareceria em rajadas).
