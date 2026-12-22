# Backend do perfil standard: ECS Fargate ARM64 atrás de um ALB, tarefa avulsa de migração e a chave KMS do CPF.
# A chave KMS do cofre de CPF mora aqui (decisão: só existe no standard, junto de quem a usa).

data "aws_region" "current" {}

locals {
  https = var.domain_name != ""
  image = "${var.ecr_repository_url}:${var.image_tag}"

  # Variáveis NÃO sensíveis. O backend em produção aceita DATABASE_URL ou DB_HOST/DB_USER/DB_PASSWORD (tarefa 0.11).
  environment = concat([
    { name = "NODE_ENV", value = "production" },
    { name = "PORT", value = tostring(var.app_port) },
    { name = "CORS_ORIGINS", value = var.cors_origins },
    { name = "AWS_REGION", value = data.aws_region.current.region },
    { name = "DB_HOST", value = var.db_host },
    { name = "DB_PORT", value = tostring(var.db_port) },
    { name = "DB_NAME", value = var.db_name },
    { name = "DB_USER", value = var.db_username },
    { name = "SES_CONFIGURATION_SET", value = var.ses_configuration_set_name },
    # Sem domínio não há identidade SES verificada: o adaptador "log" evita falhar no envio (nada sai por e-mail).
    { name = "EMAIL_PROVIDER", value = local.https ? "ses" : "log" },
    { name = "EMAIL_FROM", value = local.https ? "nao-responda@${var.domain_name}" : "nao-responda@example.invalid" },
    { name = "COGNITO_USER_POOL_ID", value = var.cognito_user_pool_id },
    { name = "COGNITO_ISSUER", value = var.cognito_issuer },
    { name = "COGNITO_BACKEND_CLIENT_ID", value = var.cognito_backend_client_id },
    { name = "CPF_KMS_KEY_ID", value = aws_kms_alias.cpf.name },
    # Cofre de CPF no KMS (o backend em produção recusa subir sem provedor explícito).
    { name = "CPF_VAULT_PROVIDER", value = "kms" },
    # Saltos de proxy confiáveis à frente do backend (padrão 1 = só o ALB): o IP do cliente vem do
    # n-ésimo X-Forwarded-For contado do fim. Aumente só se houver um CDN na frente do backend.
    { name = "TRUST_PROXY_HOPS", value = tostring(var.trust_proxy_hops) },
    # Rotinas de LGPD (padrão do backend: ligadas em produção; aqui explícito e controlável).
    { name = "CUSTOMER_PURGE_ENABLED", value = tostring(var.customer_purge_enabled) },
    { name = "LEAD_RETENTION_ENABLED", value = tostring(var.lead_retention_enabled) },
    # Geocodificação por CEP: ViaCEP + Amazon Location (sem índice, o backend cai na tabela por UF).
    { name = "GEOCODING_PROVIDER", value = "aws" },
    # Mídia do catálogo: bucket S3 (envio por POST pré-assinado) e URL pública do CloudFront.
    { name = "MEDIA_BUCKET", value = var.media_bucket },
    { name = "MEDIA_REGION", value = data.aws_region.current.region },
    { name = "MEDIA_PUBLIC_BASE_URL", value = var.media_public_base_url },
  ], var.place_index_name != "" ? [{ name = "LOCATION_PLACE_INDEX", value = var.place_index_name }] : [])

  # Segredos injetados pelo ECS (papel de execução lê SSM e Secrets Manager).
  secrets = [
    { name = "DB_PASSWORD", valueFrom = "${var.db_secret_arn}:password::" },
    { name = "JWT_SECRET", valueFrom = aws_ssm_parameter.jwt_secret.arn },
    { name = "CPF_HASH_KEY", valueFrom = var.cpf_hash_key_parameter_arn },
    { name = "CPF_VAULT_KEY", valueFrom = var.cpf_vault_key_parameter_arn },
    { name = "COGNITO_BACKEND_CLIENT_SECRET", valueFrom = var.cognito_backend_client_secret_parameter_arn },
    # Segredo compartilhado com o servidor do site (o backend só confia no x-preciosas-client-ip com ele).
    { name = "SITE_PROXY_SECRET", valueFrom = aws_ssm_parameter.site_proxy_secret.arn },
  ]

  ssm_parameter_arns = [
    aws_ssm_parameter.jwt_secret.arn,
    aws_ssm_parameter.site_proxy_secret.arn,
    var.cpf_hash_key_parameter_arn,
    var.cpf_vault_key_parameter_arn,
    var.cognito_backend_client_secret_parameter_arn,
  ]
}

# ------------------------------------------------------------ chave KMS do CPF (só standard)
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
          Principal = { AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root" }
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

# ------------------------------------------------------------ JWT_SECRET (criado aqui; o módulo base não é tocado)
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

# ------------------------------------------------------------ SITE_PROXY_SECRET (SSM; o valor nunca vai a arquivo)
# Gerado uma vez pelo Terraform (fica só no estado remoto, cifrado) e injetado no backend e no site.
# Rotação: troque o valor no SSM (ignore_changes mantém o Terraform fora) e force novo deploy dos dois.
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

# ------------------------------------------------------------ cluster
resource "aws_ecs_cluster" "main" {
  #checkov:skip=CKV_AWS_65:Container Insights desligado por custo (metricas padrao do ECS bastam)
  name = "${var.name_prefix}-cluster"

  setting {
    name  = "containerInsights"
    value = "disabled"
  }
}

# ------------------------------------------------------------ papéis
data "aws_iam_policy_document" "ecs_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${var.name_prefix}-backend-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

data "aws_iam_policy_document" "execution" {
  statement {
    sid       = "TokenDoECR"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid       = "PuxarImagem"
    actions   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
    resources = [var.ecr_repository_arn]
  }

  statement {
    sid     = "GravarLogs"
    actions = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = [
      "arn:aws:logs:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:log-group:${var.log_group_name}:*",
      "arn:aws:logs:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:log-group:${var.migrations_log_group_name}:*",
    ]
  }

  statement {
    sid       = "LerParametrosSSM"
    actions   = ["ssm:GetParameters", "ssm:GetParameter"]
    resources = local.ssm_parameter_arns
  }

  statement {
    sid       = "LerSenhaDoRDS"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [var.db_secret_arn]
  }
}

data "aws_caller_identity" "current" {}

resource "aws_iam_role_policy" "execution" {
  name   = "execucao-da-tarefa"
  role   = aws_iam_role.execution.id
  policy = data.aws_iam_policy_document.execution.json
}

resource "aws_iam_role" "task" {
  name               = "${var.name_prefix}-backend-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

resource "aws_iam_role_policy_attachment" "task_ses" {
  role       = aws_iam_role.task.name
  policy_arn = var.ses_send_policy_arn
}

data "aws_iam_policy_document" "task" {
  statement {
    sid       = "CognitoAdminDoPool"
    actions   = ["cognito-idp:Admin*"]
    resources = [var.cognito_user_pool_arn]
  }

  statement {
    sid       = "CifrarCPF"
    actions   = ["kms:Decrypt", "kms:GenerateDataKey", "kms:DescribeKey"]
    resources = [aws_kms_key.cpf.arn]
  }

  dynamic "statement" {
    for_each = var.place_index_arn != "" ? [1] : []
    content {
      sid       = "BuscarEndereco"
      actions   = ["geo:SearchPlaceIndexForText"]
      resources = [var.place_index_arn]
    }
  }
}

resource "aws_iam_role_policy" "task" {
  name   = "tarefa-do-backend"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task.json
}

# ------------------------------------------------------------ definições de tarefa
resource "aws_ecs_task_definition" "backend" {
  #checkov:skip=CKV_AWS_336:Node/Nest pode gravar em /tmp; sem teste real da imagem, raiz gravavel por ora (revisar na 0.11)
  family                   = "${var.name_prefix}-backend"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([
    {
      name                   = "backend"
      image                  = local.image
      essential              = true
      readonlyRootFilesystem = false
      portMappings           = [{ containerPort = var.app_port, protocol = "tcp" }]
      environment            = local.environment
      secrets                = local.secrets
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = var.log_group_name
          awslogs-region        = data.aws_region.current.region
          awslogs-stream-prefix = "backend"
        }
      }
    }
  ])
}

# Tarefa avulsa (run-task) antes de trocar o serviço: nunca roda migração no boot do contêiner.
resource "aws_ecs_task_definition" "migrate" {
  #checkov:skip=CKV_AWS_336:Node/TypeORM pode gravar em /tmp; sem teste real da imagem, raiz gravavel por ora (revisar na 0.11)
  family                   = "${var.name_prefix}-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([
    {
      name                   = "migrate"
      image                  = local.image
      essential              = true
      command                = var.migration_command
      readonlyRootFilesystem = false
      environment            = local.environment
      secrets                = local.secrets
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = var.migrations_log_group_name
          awslogs-region        = data.aws_region.current.region
          awslogs-stream-prefix = "migrate"
        }
      }
    }
  ])
}

# ------------------------------------------------------------ ALB
resource "aws_lb" "main" {
  #checkov:skip=CKV_AWS_91:logs de acesso do ALB exigem bucket S3 dedicado (custo/complexidade); logs da aplicacao no CloudWatch
  #checkov:skip=CKV2_AWS_28:sem WAF (custo; regra do projeto)
  #checkov:skip=CKV2_AWS_20:com domínio a porta 80 só redireciona (http_redirect); sem domínio não há certificado para HTTPS
  name                       = "${var.name_prefix}-alb"
  load_balancer_type         = "application"
  internal                   = false
  subnets                    = var.public_subnet_ids
  security_groups            = [var.alb_security_group_id]
  drop_invalid_header_fields = true
  enable_deletion_protection = true
}

resource "aws_lb_target_group" "backend" {
  #checkov:skip=CKV_AWS_378:o TLS termina no ALB; o trecho até a tarefa é interno à VPC
  name        = "${var.name_prefix}-backend"
  port        = var.app_port
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_id

  health_check {
    path                = "/health"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  deregistration_delay = 30
}

# Com domínio: 443 com ACM + 80 redirecionando. Sem domínio: só HTTP 80 (sem certificado não há HTTPS).
resource "aws_lb_listener" "https" {
  count             = local.https ? 1 : 0
  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.backend.arn
  }
}

resource "aws_lb_listener" "http_redirect" {
  count             = local.https ? 1 : 0
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"
    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }
}

resource "aws_lb_listener" "http_forward" {
  #checkov:skip=CKV_AWS_2:sem dominio nao ha certificado; HTTP 80 apenas ate existir domain_name
  #checkov:skip=CKV_AWS_103:idem: sem HTTPS nao ha politica TLS
  count             = local.https ? 0 : 1
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.backend.arn
  }
}

# ------------------------------------------------------------ serviço e autoscaling
resource "aws_ecs_service" "backend" {
  #checkov:skip=CKV_AWS_333:IP publico necessario: sem NAT (custo), as tarefas ficam em subnet publica e so aceitam trafego do ALB
  name            = "${var.name_prefix}-backend"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.backend.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.public_subnet_ids
    security_groups  = [var.app_security_group_id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.backend.arn
    container_name   = "backend"
    container_port   = var.app_port
  }

  health_check_grace_period_seconds = 60

  # O autoscaling controla o número de tarefas depois do primeiro apply.
  lifecycle {
    ignore_changes = [desired_count]
  }

  depends_on = [aws_lb_listener.https, aws_lb_listener.http_forward]
}

resource "aws_appautoscaling_target" "backend" {
  service_namespace  = "ecs"
  scalable_dimension = "ecs:service:DesiredCount"
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.backend.name}"
  min_capacity       = var.min_capacity
  max_capacity       = var.max_capacity
}

resource "aws_appautoscaling_policy" "cpu" {
  name               = "${var.name_prefix}-backend-cpu"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.backend.service_namespace
  scalable_dimension = aws_appautoscaling_target.backend.scalable_dimension
  resource_id        = aws_appautoscaling_target.backend.resource_id

  target_tracking_scaling_policy_configuration {
    target_value = 70

    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}
