# Bootstrap: aplicado UMA vez com estado local (não versionado).
# Cria o bucket de estado remoto e o acesso do GitHub Actions via OIDC.

resource "random_id" "suffix" {
  byte_length = 4
}

locals {
  state_bucket_name = var.state_bucket_name != "" ? var.state_bucket_name : "preciosas-tfstate-${random_id.suffix.hex}"
}

data "aws_caller_identity" "current" {}

# ---------------------------------------------------------------- bucket de estado
resource "aws_s3_bucket" "state" {
  #checkov:skip=CKV_AWS_144:sem replicação entre regiões do bucket de estado (custo; o versionamento já protege)
  #checkov:skip=CKV_AWS_18:sem log de acesso do bucket de estado (custo e bucket adicional)
  #checkov:skip=CKV2_AWS_62:sem notificações de eventos do S3 no bucket de estado
  #checkov:skip=CKV_AWS_145:SSE-KMS usa a chave gerenciada alias/aws/s3 (sem chave própria, que é cobrada)
  bucket = local.state_bucket_name

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = "alias/aws/s3"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket = aws_s3_bucket.state.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    id     = "expirar-versoes-antigas"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 90
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

data "aws_iam_policy_document" "state_bucket" {
  statement {
    sid       = "NegarTransporteSemTLS"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "state" {
  bucket     = aws_s3_bucket.state.id
  policy     = data.aws_iam_policy_document.state_bucket.json
  depends_on = [aws_s3_bucket_public_access_block.state]
}

# ---------------------------------------------------------------- OIDC do GitHub
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "github_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    # Só um job do Environment "production". O GitHub não deve diferenciar maiúsculas nesses nomes (não confirmado), mas
    # o IAM diferencia, e o repositório da marca já tem um "Production" (criado pela Vercel): as duas grafias.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values = flatten([
        for repo in var.github_repositories :
        [for env in ["production", "Production"] : "repo:${repo}:environment:${env}"]
      ])
    }

    # Com environment o sub não traz o ramo. Esta condição mantém "só a main" mesmo que o environment
    # fique sem regra de ramo no GitHub.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:ref"
      values   = ["refs/heads/main"]
    }
  }
}

resource "aws_iam_role" "github_actions" {
  name               = "preciosas-github-actions"
  assume_role_policy = data.aws_iam_policy_document.github_trust.json
}

# ---------------------------------------------------------------- documento de deploy (SSM)
# A única coisa que o GitHub consegue mandar a instância rodar: /opt/preciosas/deploy.sh <sha>, com o SHA validado
# pelo allowedPattern. O AWS-RunShellScript (shell livre como root) fica fora do papel.
resource "aws_ssm_document" "deploy" {
  name            = "preciosas-deploy"
  document_type   = "Command"
  document_format = "JSON"
  content         = file("${path.module}/ssm-deploy.json")
}

# Só o que o .github/workflows/deploy.yml usa. O que sobra a quem assume o papel: enviar imagens novas ao ECR e
# publicá-las pelo deploy.sh, ou seja, ainda escolhe o código que roda nos contêineres (e o backend lê os
# segredos da aplicação). Não ganha shell como root na instância. GetCommandInvocation lê a saída de qualquer
# comando da conta cujo ID se conheça.
data "aws_iam_policy_document" "github_actions" {
  #checkov:skip=CKV_AWS_111:GetCommandInvocation não aceita restrição por recurso; SendCommand e ECR push são restritos
  #checkov:skip=CKV_AWS_356:ecr:GetAuthorizationToken, ssm:GetCommandInvocation e ec2:DescribeInstances exigem Resource "*"
  statement {
    sid       = "EcrToken"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "EcrPush"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:GetDownloadUrlForLayer",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    # Criados pelo módulo base de envs/prod.
    resources = [
      for repo in ["preciosas-backend", "preciosas-admin", "preciosas-site"] :
      "arn:aws:ecr:${var.aws_region}:${data.aws_caller_identity.current.account_id}:repository/${repo}"
    ]
  }

  # Deploy: achar a instância, mandar rodar o deploy.sh e ler o resultado. SendCommand precisa de duas
  # declarações: o documento e o alvo (só instâncias com a tag Name=preciosas-app).
  statement {
    sid       = "ComandoDocumento"
    actions   = ["ssm:SendCommand"]
    resources = ["arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:document/${aws_ssm_document.deploy.name}"]
  }

  statement {
    sid       = "ComandoInstancia"
    actions   = ["ssm:SendCommand"]
    resources = ["arn:aws:ec2:${var.aws_region}:${data.aws_caller_identity.current.account_id}:instance/*"]

    condition {
      test     = "StringEquals"
      variable = "ssm:resourceTag/Name"
      values   = ["preciosas-app"]
    }
  }

  statement {
    sid       = "AcompanharComando"
    actions   = ["ssm:GetCommandInvocation", "ec2:DescribeInstances"]
    resources = ["*"]
  }
}

resource "aws_iam_policy" "github_actions" {
  name   = "preciosas-github-actions"
  policy = data.aws_iam_policy_document.github_actions.json
}

resource "aws_iam_role_policy_attachment" "github_actions" {
  role       = aws_iam_role.github_actions.name
  policy_arn = aws_iam_policy.github_actions.arn
}
