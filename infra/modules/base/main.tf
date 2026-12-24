# Base (perfil free): ECR, grupos de log e parâmetros SSM Standard (gratuitos).

locals {
  ecr_lifecycle_policy = jsonencode({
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

resource "aws_ecr_repository" "backend" {
  #checkov:skip=CKV_AWS_136:criptografia AES256 (sem KMS próprio no perfil free, custo)
  name                 = "${var.name_prefix}-backend"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "backend" {
  repository = aws_ecr_repository.backend.name

  policy = local.ecr_lifecycle_policy
}

# Painel e site. O do backend fica em recurso próprio porque já está aplicado no perfil free.
resource "aws_ecr_repository" "frontends" {
  #checkov:skip=CKV_AWS_136:criptografia AES256 (sem KMS próprio no perfil free, custo)
  for_each = toset(["admin", "site"])

  name                 = "${var.name_prefix}-${each.key}"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "frontends" {
  for_each = aws_ecr_repository.frontends

  repository = each.value.name
  policy     = local.ecr_lifecycle_policy
}

resource "aws_cloudwatch_log_group" "backend" {
  #checkov:skip=CKV_AWS_158:sem KMS próprio no perfil free (custo)
  #checkov:skip=CKV_AWS_338:retenção configurável de 30 dias por custo (não 1 ano)
  name              = "/${var.name_prefix}/backend"
  retention_in_days = var.log_retention_days
}

resource "aws_cloudwatch_log_group" "migrations" {
  #checkov:skip=CKV_AWS_158:sem KMS próprio no perfil free (custo)
  #checkov:skip=CKV_AWS_338:retenção configurável de 30 dias por custo (não 1 ano)
  name              = "/${var.name_prefix}/migrations"
  retention_in_days = var.log_retention_days
}

# Chaves do cofre de CPF: geradas uma vez; o valor nunca é regenerado pelo Terraform.
resource "random_bytes" "cpf_vault_key" {
  length = 32
}

resource "random_bytes" "cpf_hash_key" {
  length = 32
}

resource "aws_ssm_parameter" "cpf_vault_key" {
  #checkov:skip=CKV_AWS_337:usa a chave gerenciada alias/aws/ssm (gratuita), sem CMK própria no perfil free
  name  = "/${var.name_prefix}/prod/cpf-vault-key"
  type  = "SecureString"
  tier  = "Standard"
  value = random_bytes.cpf_vault_key.base64

  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "cpf_hash_key" {
  #checkov:skip=CKV_AWS_337:usa a chave gerenciada alias/aws/ssm (gratuita), sem CMK própria no perfil free
  name  = "/${var.name_prefix}/prod/cpf-hash-key"
  type  = "SecureString"
  tier  = "Standard"
  value = random_bytes.cpf_hash_key.base64

  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "deployment_profile" {
  #checkov:skip=CKV2_AWS_34:nome do perfil de implantação, não é segredo
  name  = "/${var.name_prefix}/prod/deployment-profile"
  type  = "String"
  tier  = "Standard"
  value = var.deployment_profile
}
