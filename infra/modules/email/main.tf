# SES (lado Terraform da tarefa 0.6): identidades, configuration set e política de envio.

locals {
  has_domain = var.domain_name != ""
}

# Identidade de domínio com Easy DKIM (os tokens vão para o módulo dns).
resource "aws_sesv2_email_identity" "domain" {
  count          = local.has_domain ? 1 : 0
  email_identity = var.domain_name

  configuration_set_name = aws_sesv2_configuration_set.main.configuration_set_name

  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }
}

# Identidades de e-mail para testes no sandbox (só entrega a endereços verificados).
resource "aws_sesv2_email_identity" "test_recipient" {
  for_each       = toset(var.test_recipients)
  email_identity = each.value

  configuration_set_name = aws_sesv2_configuration_set.main.configuration_set_name
}

resource "aws_sesv2_configuration_set" "main" {
  configuration_set_name = var.configuration_set_name

  reputation_options {
    reputation_metrics_enabled = true
  }

  sending_options {
    sending_enabled = true
  }

  suppression_options {
    suppressed_reasons = ["BOUNCE", "COMPLAINT"]
  }

  # O provedor lê max_delivery_seconds = 0 e quer null: diff perpétuo sem efeito real.
  lifecycle {
    ignore_changes = [delivery_options]
  }
}

data "aws_iam_policy_document" "send" {
  statement {
    sid = "EnviarPelasIdentidadesDaPreciosas"
    # Ordem que a AWS devolve (evita diff perpétuo no plano).
    actions = ["ses:SendRawEmail", "ses:SendEmail"]
    resources = concat(
      aws_sesv2_email_identity.domain[*].arn,
      [for i in aws_sesv2_email_identity.test_recipient : i.arn],
      [aws_sesv2_configuration_set.main.arn],
    )
  }
}

resource "aws_iam_policy" "send" {
  name        = "${var.name_prefix}-ses-send"
  description = "Permite enviar e-mail pelas identidades SES do sistema, com o configuration set."
  policy      = data.aws_iam_policy_document.send.json
}
