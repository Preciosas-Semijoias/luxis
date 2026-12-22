# Front-ends do perfil standard (risco R1).
#  - frontend_hosting = "amplify": dois aws_amplify_app (WEB_COMPUTE, SSR) em monorepo.
#  - frontend_hosting = "ecs": plano B, contêineres no cluster do backend com regras por host no ALB.
# Ver infra/README.md (decisão R1).

data "aws_region" "current" {}

locals {
  amplify = var.frontend_hosting == "amplify"
  ecs     = var.frontend_hosting == "ecs" && var.domain_name != ""

  has_domain = var.domain_name != ""
  has_repo   = var.github_access_token != ""

  # Apps conhecidos. O site só existe com site_enabled.
  apps = merge(
    {
      admin = {
        app_root = "frontend"
        name     = "${var.name_prefix}-admin"
        hosts    = local.has_domain ? ["app.${var.domain_name}"] : []
        priority = 10
        env      = []
        secrets  = []
      }
    },
    var.site_enabled ? {
      site = {
        app_root = "site"
        name     = "${var.name_prefix}-site"
        hosts    = local.has_domain ? [var.domain_name, "www.${var.domain_name}"] : []
        priority = 20
        env = [
          # Saltos de proxy confiáveis à frente do site (o IP do cliente é o n-ésimo do fim do X-Forwarded-For):
          # 1 = só o ALB; 2 (ou mais) se houver um CDN na frente do site.
          { name = "TRUST_PROXY_HOPS", value = tostring(var.site_trust_proxy_hops) },
          { name = "NEXT_PUBLIC_SITE_URL", value = local.has_domain ? "https://${var.domain_name}" : "" },
          # Também vai como --build-arg na imagem (next.config.ts lê no build); aqui vale para o servidor.
          { name = "MEDIA_PUBLIC_BASE_URL", value = var.media_public_base_url },
        ]
        # Mesmo segredo do backend: habilita o x-preciosas-client-ip (limites de taxa por IP real).
        secrets = var.site_proxy_secret_enabled ? [
          { name = "SITE_PROXY_SECRET", valueFrom = var.site_proxy_secret_parameter_arn },
        ] : []
      }
    } : {}
  )

  # ARNs dos segredos usados por algum app ECS (para o papel de execução).
  secret_arns = distinct(flatten([for a in values(local.ecs_apps) : [for sec in a.secrets : sec.valueFrom]]))

  amplify_apps = local.amplify ? local.apps : {}
  ecs_apps     = local.ecs ? local.apps : {}
}

# ============================================================ Amplify
resource "aws_amplify_app" "this" {
  #checkov:skip=CKV_AWS_363:nao se aplica; sem funcoes Lambda
  for_each = local.amplify_apps

  name         = each.value.name
  platform     = "WEB_COMPUTE"
  repository   = local.has_repo ? "https://github.com/${var.github_repository}" : null
  access_token = local.has_repo ? var.github_access_token : null

  # Monorepo npm workspaces: instala na raiz e builda só o app (appRoot).
  build_spec = <<-EOT
    version: 1
    applications:
      - appRoot: ${each.value.app_root}
        frontend:
          phases:
            preBuild:
              commands:
                - cd .. && npm ci
            build:
              commands:
                - npm run build
          artifacts:
            baseDirectory: .next
            files:
              - '**/*'
          cache:
            paths:
              - ../node_modules/**/*
              - .next/cache/**/*
  EOT

  enable_auto_branch_creation = false
  enable_branch_auto_build    = false
  enable_basic_auth           = false

  environment_variables = {
    AMPLIFY_MONOREPO_APP_ROOT = each.value.app_root
    BACKEND_URL               = var.backend_url
    NEXT_PUBLIC_API_URL       = var.backend_url
    # next.config.ts do site lê no `next build` (remotePatterns do next/image); o painel ignora.
    MEDIA_PUBLIC_BASE_URL = var.media_public_base_url
  }
}

resource "aws_amplify_branch" "main" {
  for_each = local.amplify_apps

  app_id            = aws_amplify_app.this[each.key].id
  branch_name       = var.branch_name
  framework         = "Next.js - SSR"
  stage             = "PRODUCTION"
  enable_auto_build = var.enable_auto_build
}

resource "aws_amplify_domain_association" "this" {
  for_each = local.has_domain ? local.amplify_apps : {}

  app_id      = aws_amplify_app.this[each.key].id
  domain_name = var.domain_name

  # Admin em app.<dominio>; site no apex (prefixo vazio) e em www.
  dynamic "sub_domain" {
    for_each = each.key == "admin" ? ["app"] : ["", "www"]
    content {
      branch_name = aws_amplify_branch.main[each.key].branch_name
      prefix      = sub_domain.value
    }
  }

  wait_for_verification = false
}

# ============================================================ ECS (plano B)
resource "aws_ecr_repository" "this" {
  #checkov:skip=CKV_AWS_136:criptografia AES256 (sem KMS proprio, custo)
  for_each = local.ecs_apps

  name                 = each.value.name
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "this" {
  for_each = local.ecs_apps

  repository = aws_ecr_repository.this[each.key].name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Expira imagens sem tag após 7 dias"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 7
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Mantém as 10 últimas imagens"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 10
        }
        action = { type = "expire" }
      },
    ]
  })
}

resource "aws_cloudwatch_log_group" "this" {
  #checkov:skip=CKV_AWS_158:sem KMS proprio (custo)
  #checkov:skip=CKV_AWS_338:retencao de 30 dias por custo (nao 1 ano)
  for_each = local.ecs_apps

  name              = "/${var.name_prefix}/${each.key}"
  retention_in_days = var.log_retention_days
}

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
  count              = local.ecs ? 1 : 0
  name               = "${var.name_prefix}-frontends-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

data "aws_iam_policy_document" "execution" {
  count = local.ecs ? 1 : 0

  statement {
    sid       = "TokenDoECR"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  # Só os parâmetros de segredo realmente injetados nas tarefas (hoje: SITE_PROXY_SECRET no site).
  dynamic "statement" {
    for_each = length(flatten([for a in values(local.ecs_apps) : a.secrets])) > 0 ? [1] : []
    content {
      sid       = "LerSegredosSSM"
      actions   = ["ssm:GetParameters", "ssm:GetParameter"]
      resources = local.secret_arns
    }
  }

  statement {
    sid       = "PuxarImagens"
    actions   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
    resources = [for r in aws_ecr_repository.this : r.arn]
  }

  statement {
    sid       = "GravarLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = [for g in aws_cloudwatch_log_group.this : "${g.arn}:*"]
  }
}

resource "aws_iam_role_policy" "execution" {
  count  = local.ecs ? 1 : 0
  name   = "execucao-da-tarefa"
  role   = aws_iam_role.execution[0].id
  policy = data.aws_iam_policy_document.execution[0].json
}

resource "aws_ecs_task_definition" "this" {
  for_each = local.ecs_apps

  family                   = each.value.name
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = aws_iam_role.execution[0].arn

  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([
    {
      name                   = each.key
      image                  = "${aws_ecr_repository.this[each.key].repository_url}:${var.image_tag}"
      essential              = true
      readonlyRootFilesystem = false
      portMappings           = [{ containerPort = var.app_port, protocol = "tcp" }]
      # NEXT_PUBLIC_* são embutidas no bundle em tempo de build (ver os Dockerfiles); aqui valem só para o servidor.
      environment = concat([
        { name = "NODE_ENV", value = "production" },
        { name = "PORT", value = tostring(var.app_port) },
        { name = "HOSTNAME", value = "0.0.0.0" },
        { name = "BACKEND_URL", value = var.backend_url },
        { name = "NEXT_PUBLIC_API_URL", value = var.backend_url },
      ], each.value.env)
      secrets = each.value.secrets
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.this[each.key].name
          awslogs-region        = data.aws_region.current.region
          awslogs-stream-prefix = each.key
        }
      }
    }
  ])
}

resource "aws_lb_target_group" "this" {
  #checkov:skip=CKV_AWS_378:o TLS termina no ALB; o trecho até a tarefa é interno à VPC
  for_each = local.ecs_apps

  name        = each.value.name
  port        = var.app_port
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_id

  health_check {
    path                = "/"
    matcher             = "200-399"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  deregistration_delay = 30
}

resource "aws_lb_listener_rule" "this" {
  for_each = local.ecs_apps

  listener_arn = var.listener_arn
  priority     = each.value.priority

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.this[each.key].arn
  }

  condition {
    host_header {
      values = each.value.hosts
    }
  }
}

resource "aws_ecs_service" "this" {
  #checkov:skip=CKV_AWS_333:IP publico necessario: sem NAT (custo), as tarefas ficam em subnet publica e so aceitam trafego do ALB
  for_each = local.ecs_apps

  name            = each.value.name
  cluster         = var.cluster_arn
  task_definition = aws_ecs_task_definition.this[each.key].arn
  desired_count   = 1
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
    target_group_arn = aws_lb_target_group.this[each.key].arn
    container_name   = each.key
    container_port   = var.app_port
  }

  health_check_grace_period_seconds = 60

  depends_on = [aws_lb_listener_rule.this]
}
