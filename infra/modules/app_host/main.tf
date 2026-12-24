# Instância única do perfil standard: uma EC2 ARM64 com Docker Compose (Caddy, backend, painel e site).
# Aqui ficam a máquina, o papel IAM, a chave KMS do CPF, os segredos do backend e o bucket de configuração.
# Os arquivos da máquina moram em infra/host/ e chegam pelo bucket; nenhum segredo passa por ele.

data "aws_region" "current" {}

data "aws_caller_identity" "current" {}

locals {
  account_id         = data.aws_caller_identity.current.account_id
  region             = data.aws_region.current.region
  config_bucket_name = "${var.name_prefix}-config-${local.account_id}"
  host_dir           = "${path.module}/../../host"

  # Plugin do Compose (docker-compose-linux-aarch64). SHA-256 publicado no próprio release, em
  # https://github.com/docker/compose/releases/download/<versão>/docker-compose-linux-aarch64.sha256
  compose_version = "v5.8.1"
  compose_sha256  = "e169103deb35aa6633a78eca0a2a0658275d573dd689a33c839c71badfa00cce"

  # Variáveis NÃO sensíveis do backend.
  environment = merge(
    {
      NODE_ENV     = "production"
      PORT         = "3000"
      CORS_ORIGINS = var.cors_origins
      AWS_REGION   = local.region

      # Duração da sessão do painel. Sem ela o backend não consegue assinar o token e todo login dá 500.
      JWT_EXPIRATION_TIME = "1d"

      DB_HOST = var.db_host
      DB_PORT = tostring(var.db_port)
      DB_NAME = var.db_name
      # A aplicação usa um usuário sem posse das tabelas; o administrador fica para a migração, que o cria.
      DB_USER        = "preciosas_app"
      DB_MASTER_USER = var.db_username

      EMAIL_PROVIDER           = "ses"
      EMAIL_FROM               = var.email_from
      EMAIL_RESET_PASSWORD_URL = "https://app.${var.domain_name}/reset-password"
      SES_CONFIGURATION_SET    = var.ses_configuration_set_name

      COGNITO_USER_POOL_ID      = var.cognito_user_pool_id
      COGNITO_ISSUER            = var.cognito_issuer
      COGNITO_BACKEND_CLIENT_ID = var.cognito_backend_client_id

      # Cofre de CPF no KMS (o backend em produção recusa subir sem provedor explícito).
      CPF_KMS_KEY_ID     = aws_kms_alias.cpf.name
      CPF_VAULT_PROVIDER = "kms"

      # Um salto de proxy à frente do backend: o Caddy.
      TRUST_PROXY_HOPS = "1"

      # Rotinas de LGPD (padrão do backend: ligadas em produção; aqui explícito e controlável).
      CUSTOMER_PURGE_ENABLED = tostring(var.customer_purge_enabled)
      LEAD_RETENTION_ENABLED = tostring(var.lead_retention_enabled)

      # Geocodificação por CEP: ViaCEP + Amazon Location (sem índice, o backend cai na tabela por UF).
      GEOCODING_PROVIDER = "aws"

      # Mídia do catálogo: bucket S3 (envio por POST pré-assinado) e URL pública do CloudFront.
      MEDIA_BUCKET          = var.media_bucket
      MEDIA_REGION          = local.region
      MEDIA_PUBLIC_BASE_URL = var.media_public_base_url
    },
    var.place_index_name != "" ? { LOCATION_PLACE_INDEX = var.place_index_name } : {},
  )

  # Variável de ambiente => nome do parâmetro SSM (SecureString). A instância lê os valores no deploy.
  secret_parameters = {
    DB_PASSWORD                   = var.db_password_parameter_name
    DB_APP_PASSWORD               = var.db_app_password_parameter_name
    JWT_SECRET                    = aws_ssm_parameter.jwt_secret.name
    CPF_HASH_KEY                  = var.cpf_hash_key_parameter_name
    CPF_VAULT_KEY                 = var.cpf_vault_key_parameter_name
    COGNITO_BACKEND_CLIENT_SECRET = var.cognito_backend_client_secret_parameter_name
    # Segredo compartilhado com os servidores do site e do painel (o backend só confia no x-preciosas-client-ip com ele).
    SITE_PROXY_SECRET = aws_ssm_parameter.site_proxy_secret.name
  }
}

# ------------------------------------------------------------ chave KMS do CPF
locals {
  # Política da chave: (1) a conta mantém o controle por IAM (sem isto a chave fica sem dono); (2) NEGA
  # cifrar, decifrar e gerar chave de dados para qualquer um sem a chave de contexto de cifra exigida
  # (kms:EncryptionContextKeys), sem fixar o VALOR (o backend inclui o id da cliente, que varia). Uma
  # negação por chave: ForAllValues:StringNotEquals dispara quando NENHUMA chave do contexto da
  # requisição é igual à exigida (inclusive contexto vazio). Não cobre ReEncrypt (ninguém o recebe).
  cpf_kms_policy = {
    Version = "2012-10-17"
    Statement = concat(
      [
        {
          Sid       = "ContaGerenciaPorIAM"
          Effect    = "Allow"
          Principal = { AWS = "arn:aws:iam::${local.account_id}:root" }
          Action    = "kms:*"
          Resource  = "*"
        },
      ],
      [
        for k in var.cpf_kms_required_context_keys : {
          Sid       = "ExigirContexto${replace(title(replace(k, "_", " ")), " ", "")}"
          Effect    = "Deny"
          Principal = { AWS = "*" }
          Action = [
            "kms:Encrypt",
            "kms:Decrypt",
            "kms:GenerateDataKey",
            "kms:GenerateDataKeyWithoutPlaintext",
          ]
          Resource = "*"
          Condition = {
            "ForAllValues:StringNotEquals" = { "kms:EncryptionContextKeys" = [k] }
          }
        }
      ],
    )
  }
}

resource "aws_kms_key" "cpf" {
  description             = "Cifra do CPF (cofre) do sistema"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  policy                  = jsonencode(local.cpf_kms_policy)

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_kms_alias" "cpf" {
  name          = "alias/${var.name_prefix}-cpf"
  target_key_id = aws_kms_key.cpf.key_id
}

# ------------------------------------------------------------ JWT_SECRET
resource "random_password" "jwt_secret" {
  length  = 64
  special = false
}

resource "aws_ssm_parameter" "jwt_secret" {
  #checkov:skip=CKV_AWS_337:usa a chave gerenciada alias/aws/ssm (gratuita), sem CMK propria
  name  = "/${var.name_prefix}/prod/jwt-secret"
  type  = "SecureString"
  tier  = "Standard"
  value = random_password.jwt_secret.result

  lifecycle {
    ignore_changes = [value]
  }
}

# ------------------------------------------------------------ SITE_PROXY_SECRET
# Gerado uma vez pelo Terraform (fica só no estado remoto, cifrado) e injetado no backend, no site e no painel.
# Rotação: troque o valor no SSM (ignore_changes mantém o Terraform fora) e rode um deploy.
resource "random_password" "site_proxy_secret" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "site_proxy_secret" {
  #checkov:skip=CKV_AWS_337:usa a chave gerenciada alias/aws/ssm (gratuita), sem CMK propria
  name  = "/${var.name_prefix}/prod/site-proxy-secret"
  type  = "SecureString"
  tier  = "Standard"
  value = random_password.site_proxy_secret.result

  lifecycle {
    ignore_changes = [value]
  }
}

# ------------------------------------------------------------ logs dos contêineres (os do backend ficam no módulo base)
resource "aws_cloudwatch_log_group" "containers" {
  #checkov:skip=CKV_AWS_158:sem KMS proprio (custo)
  #checkov:skip=CKV_AWS_338:retencao de 30 dias por custo (nao 1 ano)
  for_each = toset(["admin", "site", "caddy"])

  name              = "/${var.name_prefix}/${each.key}"
  retention_in_days = 30
}

# ------------------------------------------------------------ bucket de configuração
resource "aws_s3_bucket" "config" {
  #checkov:skip=CKV_AWS_144:sem replicação entre regiões (custo); o conteúdo é recriado pelo Terraform
  #checkov:skip=CKV_AWS_18:sem log de acesso (custo e bucket adicional)
  #checkov:skip=CKV_AWS_21:sem versionamento: os arquivos são versionados no git
  #checkov:skip=CKV_AWS_145:criptografia AES256 (sem KMS próprio, custo); não há segredo no bucket
  #checkov:skip=CKV2_AWS_62:nada consome eventos deste bucket
  bucket = local.config_bucket_name
}

resource "aws_s3_bucket_public_access_block" "config" {
  bucket                  = aws_s3_bucket.config.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "config" {
  bucket = aws_s3_bucket.config.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "config" {
  bucket = aws_s3_bucket.config.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "config" {
  bucket = aws_s3_bucket.config.id

  rule {
    id     = "abortar-envios-incompletos"
    status = "Enabled"

    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

# Diretório ausente ou vazio: nenhum objeto.
resource "aws_s3_object" "host" {
  for_each = fileset(local.host_dir, "**")

  bucket      = aws_s3_bucket.config.id
  key         = "host/${each.value}"
  source      = "${local.host_dir}/${each.value}"
  source_hash = filemd5("${local.host_dir}/${each.value}")
}

# Lido pelos scripts de infra/host/. Só nomes e valores não sensíveis.
resource "aws_s3_object" "env" {
  bucket       = aws_s3_bucket.config.id
  key          = "host/env.json"
  content_type = "application/json"

  content = jsonencode({
    domain_name       = var.domain_name
    aws_region        = local.region
    config_bucket     = aws_s3_bucket.config.bucket
    ecr_registry      = "${local.account_id}.dkr.ecr.${local.region}.amazonaws.com"
    environment       = local.environment
    secret_parameters = local.secret_parameters
  })
}

# ------------------------------------------------------------ papel da instância
data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "app" {
  name               = "${var.name_prefix}-app"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_instance_profile" "app" {
  name = "${var.name_prefix}-app"
  role = aws_iam_role.app.name
}

# O que a aplicação (backend) usa. SES e S3 de mídia vêm das políticas dos módulos email e media.
# jsonencode (e não data source) para os testes enxergarem as ações.
# Cadastro, login e senha da cliente (SignUp, InitiateAuth etc.) não são assinados com o papel.
locals {
  backend_policy = {
    Version = "2012-10-17"
    Statement = concat(
      [
        {
          Sid    = "CognitoAdminDoPool"
          Effect = "Allow"
          # Só o que o backend chama: busca, exclusão e purga de contas não confirmadas.
          Action   = ["cognito-idp:AdminGetUser", "cognito-idp:AdminDeleteUser", "cognito-idp:ListUsers"]
          Resource = var.cognito_user_pool_arn
        },
        {
          Sid      = "CifrarCPF"
          Effect   = "Allow"
          Action   = ["kms:Decrypt", "kms:GenerateDataKey", "kms:DescribeKey"]
          Resource = aws_kms_key.cpf.arn
        },
      ],
      [
        for name in var.place_index_name != "" ? [var.place_index_name] : [] : {
          Sid      = "BuscarEndereco"
          Effect   = "Allow"
          Action   = ["geo:SearchPlaceIndexForText"]
          Resource = var.place_index_arn
        }
      ],
    )
  }
}

resource "aws_iam_role_policy" "backend" {
  name   = "backend"
  role   = aws_iam_role.app.id
  policy = jsonencode(local.backend_policy)
}

# O que a máquina usa para subir e fazer deploy.
data "aws_iam_policy_document" "deploy" {
  statement {
    sid       = "LerParametrosSSM"
    actions   = ["ssm:GetParameters", "ssm:GetParameter"]
    resources = ["arn:aws:ssm:${local.region}:${local.account_id}:parameter/${var.name_prefix}/prod/*"]
  }

  statement {
    sid       = "ListarConfiguracao"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.config.arn]
  }

  statement {
    sid       = "LerConfiguracao"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.config.arn}/host/*"]
  }

  statement {
    sid       = "TokenDoECR"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid       = "PuxarImagens"
    actions   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
    resources = var.ecr_repository_arns
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "deploy"
  role   = aws_iam_role.app.id
  policy = data.aws_iam_policy_document.deploy.json
}

resource "aws_iam_role_policy_attachment" "ses" {
  role       = aws_iam_role.app.name
  policy_arn = var.ses_send_policy_arn
}

# A AmazonSSMManagedInstanceCore libera GetParameter em "*"; a negação devolve a
# restrição aos parâmetros da aplicação.
resource "aws_iam_role_policy" "ssm_parameters_boundary" {
  name = "ssm-so-os-parametros-da-aplicacao"
  role = aws_iam_role.app.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid         = "NegarParametrosDeFora"
      Effect      = "Deny"
      Action      = ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath", "ssm:GetParameterHistory"]
      NotResource = "arn:aws:ssm:${local.region}:${local.account_id}:parameter/${var.name_prefix}/prod/*"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "managed" {
  for_each = toset(["AmazonSSMManagedInstanceCore", "CloudWatchAgentServerPolicy"])

  role       = aws_iam_role.app.name
  policy_arn = "arn:aws:iam::aws:policy/${each.key}"
}

# ------------------------------------------------------------ rede da instância
# Toda a entrada do SG da aplicação está aqui. A porta 80 serve ao redirecionamento e ao desafio do Let's Encrypt.
resource "aws_vpc_security_group_ingress_rule" "public" {
  #checkov:skip=CKV_AWS_260:porta 80 aberta de propósito: redireciona a HTTPS e valida o certificado
  for_each = { http = 80, https = 443 }

  security_group_id = var.security_group_id
  description       = "${upper(each.key)} da internet"
  ip_protocol       = "tcp"
  from_port         = each.value
  to_port           = each.value
  cidr_ipv4         = "0.0.0.0/0"
}

# Interface e IP fixo criados antes da instância: ela já nasce com saída para a internet (o user_data
# precisa) e mantém o endereço se for recriada.
resource "aws_network_interface" "app" {
  subnet_id       = var.subnet_id
  security_groups = [var.security_group_id]
  description     = "Interface da instancia da aplicacao"

  tags = { Name = "${var.name_prefix}-app" }
}

resource "aws_eip" "app" {
  domain            = "vpc"
  network_interface = aws_network_interface.app.id

  tags = { Name = "${var.name_prefix}-app" }
}

# ------------------------------------------------------------ instância
data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

resource "aws_instance" "app" {
  #checkov:skip=CKV_AWS_126:monitoramento detalhado desligado por custo; métricas de 5 minutos e o agente bastam
  ami                  = data.aws_ssm_parameter.al2023.insecure_value
  instance_type        = "t4g.small"
  iam_instance_profile = aws_iam_instance_profile.app.name
  ebs_optimized        = true

  # O script só roda no primeiro boot. Mudá-lo não recria a instância.
  user_data_replace_on_change = false
  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    region          = local.region
    config_bucket   = local.config_bucket_name
    swap_mb         = 2048
    compose_version = local.compose_version
    compose_sha256  = local.compose_sha256
  })

  primary_network_interface {
    network_interface_id = aws_network_interface.app.id
  }

  # Limite 2: o backend, dentro do contêiner, está a um salto a mais dos metadados. Os outros
  # contêineres são bloqueados no DOCKER-USER (infra/host/).
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  # "standard": sem créditos a CPU fica presa na base (20%), mas nunca há cobrança à parte. Em "unlimited"
  # o excedente custaria até US$ 47/mês e passaria do teto do projeto. A instância nova começa sem créditos.
  credit_specification {
    cpu_credits = "standard"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 30
    encrypted   = true
  }

  maintenance_options {
    auto_recovery = "default"
  }

  # O workflow de deploy acha a instância por esta tag.
  tags = { Name = "${var.name_prefix}-app" }

  lifecycle {
    ignore_changes = [ami]
  }

  # O user_data usa a internet, o papel e os arquivos do bucket já no primeiro boot.
  depends_on = [
    aws_eip.app,
    aws_iam_role_policy.backend,
    aws_iam_role_policy.deploy,
    aws_iam_role_policy_attachment.managed,
    aws_s3_object.env,
    aws_s3_object.host,
  ]
}
