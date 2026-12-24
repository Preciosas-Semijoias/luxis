locals {
  is_standard = var.deployment_profile == "standard"
  has_domain  = var.domain_name != ""

  # Remetente do Cognito e do backend.
  email_from = "nao-responda@${var.domain_name}"

  # Origens do CORS (backend e bucket de mídia): painel, site e extras explícitas. Sem domínio (só no free)
  # vai uma origem .invalid, que não casa com navegador nenhum: a lista do bucket não pode ficar vazia.
  cors_origins = concat(
    local.has_domain ? ["https://app.${var.domain_name}", "https://${var.domain_name}", "https://www.${var.domain_name}"] : [],
    var.extra_cors_origins,
  )
  media_cors_origins = length(local.cors_origins) > 0 ? local.cors_origins : ["https://sem-dominio.invalid"]
}

# ------------------------------------------------------------ sempre (perfil free)
module "base" {
  source = "../../modules/base"

  deployment_profile = var.deployment_profile
}

module "email" {
  source = "../../modules/email"

  domain_name     = var.domain_name
  test_recipients = var.ses_test_recipients
}

# No free o SES fica em sandbox e não serve para clientes reais: o Cognito usa o remetente padrão.
# No standard envia pelo SES; a AWS exige o domínio já verificado (DKIM) ao aplicar.
module "auth" {
  source = "../../modules/auth"

  ses_from_identity_arn = local.is_standard ? module.email.domain_identity_arn : ""
  ses_from_email        = local.is_standard ? local.email_from : ""
}

# ------------------------------------------------------------ somente standard (nada disto existe no free)
module "network" {
  source = "../../modules/network"
  count  = local.is_standard ? 1 : 0

  enable_flow_logs = var.enable_flow_logs
}

# Índice do Amazon Location (só standard; sem taxa fixa, cobra por requisição).
module "location" {
  source = "../../modules/location"
  count  = local.is_standard && var.enable_place_index ? 1 : 0

  data_source  = var.place_index_data_source
  intended_use = var.place_index_intended_use
}

# prevent_destroy no banco: voltar ao free (count 1 -> 0) falha de propósito; ver README.
module "database" {
  source = "../../modules/database"
  count  = local.is_standard ? 1 : 0

  subnet_ids        = module.network[0].private_subnet_ids
  security_group_id = module.network[0].db_security_group_id
}

# Mídia do catálogo (S3 privado + CloudFront), nos dois perfis (custo ≈ zero). No free não há backend:
# sem papel da instância, o módulo não cria política IAM. No standard o papel recebe PutObject/DeleteObject em product-models/* e campaigns/*.
module "media" {
  source = "../../modules/media"

  task_role_name  = local.is_standard ? module.app_host[0].role_name : ""
  allowed_origins = local.media_cors_origins
}

module "app_host" {
  source = "../../modules/app_host"
  count  = local.is_standard ? 1 : 0

  subnet_id         = module.network[0].public_subnet_ids[0]
  security_group_id = module.network[0].app_security_group_id

  domain_name         = var.domain_name
  cors_origins        = join(",", local.cors_origins)
  ecr_repository_arns = module.base.ecr_repository_arns

  customer_purge_enabled = var.customer_purge_enabled
  lead_retention_enabled = var.lead_retention_enabled
  place_index_name       = var.enable_place_index ? module.location[0].index_name : ""
  place_index_arn        = var.enable_place_index ? module.location[0].index_arn : ""
  media_bucket           = module.media.bucket_name
  media_public_base_url  = module.media.public_base_url

  db_host                    = module.database[0].endpoint
  db_port                    = module.database[0].port
  db_name                    = module.database[0].db_name
  db_username                = module.database[0].master_username
  db_password_parameter_name = module.database[0].password_parameter_name

  db_app_password_parameter_name = module.database[0].app_password_parameter_name

  cpf_hash_key_parameter_name                  = module.base.cpf_hash_key_parameter_name
  cpf_vault_key_parameter_name                 = module.base.cpf_vault_key_parameter_name
  cognito_user_pool_arn                        = module.auth.user_pool_arn
  cognito_user_pool_id                         = module.auth.user_pool_id
  cognito_issuer                               = module.auth.issuer
  cognito_backend_client_id                    = module.auth.backend_client_id
  cognito_backend_client_secret_parameter_name = module.auth.backend_client_secret_parameter_name
  email_from                                   = local.email_from
  ses_send_policy_arn                          = module.email.send_policy_arn
  ses_configuration_set_name                   = module.email.configuration_set_name
}

module "dns" {
  source = "../../modules/dns"
  count  = local.is_standard ? 1 : 0

  domain_name   = var.domain_name
  app_public_ip = module.app_host[0].public_ip
  dkim_tokens   = module.email.dkim_tokens
}

# Alarmes só no standard; os Budgets valem em qualquer perfil quando enable_budgets = true.
module "monitoring" {
  source = "../../modules/monitoring"
  count  = local.is_standard || var.enable_budgets ? 1 : 0

  alert_email    = var.alert_email
  enable_alarms  = local.is_standard
  enable_budgets = var.enable_budgets
  # No standard o gasto normal passa de US$ 20, e esse orçamento avisaria todo mês.
  budget_limits_usd = local.is_standard ? [45, 90] : [20, 45, 90]

  instance_id            = local.is_standard ? module.app_host[0].instance_id : ""
  db_instance_identifier = local.is_standard ? module.database[0].instance_identifier : ""
}
