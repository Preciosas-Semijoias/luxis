# Cognito (clientes finais do catálogo). Dados pessoais (nome, telefone, CPF) ficam no banco do sistema;
# o pool guarda apenas o e-mail.

locals {
  # Decide pelo remetente, que é conhecido no plano (o ARN da identidade só existe depois do apply).
  use_ses = var.ses_from_email != ""
}

resource "aws_cognito_user_pool" "customers" {
  #checkov:skip=CKV_AWS_363:sem Lambda/trigger customizado neste pool
  name = "${var.name_prefix}-customers"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "OPTIONAL"
  user_pool_tier           = "LITE"
  deletion_protection      = "ACTIVE"

  # Troca de e-mail (possível com o access token da própria cliente) só vale depois do código no endereço
  # novo; até lá o atributo antigo, verificado, continua valendo.
  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  username_configuration {
    case_sensitive = false
  }

  # Somente o e-mail; nenhum atributo customizado.
  schema {
    name                = "email"
    attribute_data_type = "String"
    required            = true
    mutable             = true

    string_attribute_constraints {
      min_length = 0
      max_length = 2048
    }
  }

  password_policy {
    minimum_length                   = 10
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = false
    temporary_password_validity_days = 7
  }

  # TOTP apenas (SMS custa).
  software_token_mfa_configuration {
    enabled = true
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  # Sem SES (perfil free) usa o remetente padrão do Cognito.
  email_configuration {
    email_sending_account = local.use_ses ? "DEVELOPER" : "COGNITO_DEFAULT"
    source_arn            = local.use_ses ? var.ses_from_identity_arn : null
    from_email_address    = local.use_ses ? var.ses_from_email : null
  }

  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Preciosas Semijoias: seu código de verificação"
    email_message        = "Seu código de verificação da Preciosas Semijoias é {####}."
  }

  admin_create_user_config {
    allow_admin_create_user_only = false
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Cliente do BFF (backend): com segredo, fluxo de senha no servidor.
resource "aws_cognito_user_pool_client" "backend" {
  name         = "${var.name_prefix}-backend"
  user_pool_id = aws_cognito_user_pool.customers.id

  generate_secret               = true
  explicit_auth_flows           = ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  access_token_validity  = 60
  id_token_validity      = 60
  refresh_token_validity = 30

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }

  read_attributes  = ["email", "email_verified"]
  write_attributes = ["email"]
}

# Cliente do app futuro: público (sem segredo), SRP.
resource "aws_cognito_user_pool_client" "app" {
  name         = "${var.name_prefix}-app"
  user_pool_id = aws_cognito_user_pool.customers.id

  generate_secret               = false
  explicit_auth_flows           = ["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  access_token_validity  = 60
  id_token_validity      = 60
  refresh_token_validity = 30

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }

  read_attributes  = ["email", "email_verified"]
  write_attributes = ["email"]
}

# ------------------------------------------------------------------ SSM (Standard, gratuito)
resource "aws_ssm_parameter" "user_pool_id" {
  #checkov:skip=CKV2_AWS_34:identificador público, não é segredo
  name  = "/${var.name_prefix}/prod/cognito/user-pool-id"
  type  = "String"
  tier  = "Standard"
  value = aws_cognito_user_pool.customers.id
}

resource "aws_ssm_parameter" "issuer" {
  #checkov:skip=CKV2_AWS_34:identificador público, não é segredo
  name  = "/${var.name_prefix}/prod/cognito/issuer"
  type  = "String"
  tier  = "Standard"
  value = "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com/${aws_cognito_user_pool.customers.id}"
}

resource "aws_ssm_parameter" "backend_client_id" {
  #checkov:skip=CKV2_AWS_34:identificador público, não é segredo
  name  = "/${var.name_prefix}/prod/cognito/backend-client-id"
  type  = "String"
  tier  = "Standard"
  value = aws_cognito_user_pool_client.backend.id
}

resource "aws_ssm_parameter" "app_client_id" {
  #checkov:skip=CKV2_AWS_34:identificador público, não é segredo
  name  = "/${var.name_prefix}/prod/cognito/app-client-id"
  type  = "String"
  tier  = "Standard"
  value = aws_cognito_user_pool_client.app.id
}

resource "aws_ssm_parameter" "backend_client_secret" {
  #checkov:skip=CKV_AWS_337:usa a chave gerenciada alias/aws/ssm (gratuita), sem CMK própria no perfil free
  name  = "/${var.name_prefix}/prod/cognito/backend-client-secret"
  type  = "SecureString"
  tier  = "Standard"
  value = aws_cognito_user_pool_client.backend.client_secret
}

data "aws_region" "current" {}
