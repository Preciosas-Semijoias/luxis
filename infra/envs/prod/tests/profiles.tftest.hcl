# Testes dos perfis sem tocar a AWS (command = plan + providers simulados).
#   terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod test
# Critério: no free nada de rede/banco/ECS/ALB/Amplify/Route53/KMS/budget; no standard eles entram no plano.

mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = {
      names = ["us-east-2a", "us-east-2b", "us-east-2c"]
    }
  }

  mock_data "aws_region" {
    defaults = {
      name   = "us-east-2"
      region = "us-east-2"
    }
  }

  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }

  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }
}

mock_provider "random" {}

# ------------------------------------------------------------ free
run "free_sem_recursos_pagos" {
  command = plan

  variables {
    deployment_profile = "free"
    enable_budgets     = false
    domain_name        = "exemplo.test"
  }

  assert {
    condition     = length(module.network) == 0 && length(module.database) == 0 && length(module.backend) == 0
    error_message = "free não pode planejar network, database nem backend"
  }

  assert {
    condition     = length(module.frontends) == 0 && length(module.dns) == 0 && length(module.monitoring) == 0
    error_message = "free não pode planejar frontends, dns nem monitoring (sem budgets)"
  }

  assert {
    condition     = length(module.location) == 0
    error_message = "free não pode planejar o índice do Amazon Location"
  }
}

# ------------------------------------------------------------ free + budgets: só o orçamento
run "free_com_budgets_so_orcamento" {
  command = plan

  variables {
    deployment_profile = "free"
    enable_budgets     = true
    alert_email        = "alertas@exemplo.test"
  }

  assert {
    condition     = length(module.monitoring) == 1 && length(module.backend) == 0 && length(module.database) == 0
    error_message = "free com budgets cria só o monitoring"
  }

  assert {
    condition     = length(module.monitoring[0].budget_names) == 2
    error_message = "esperados 2 orçamentos (US$ 20 e US$ 90)"
  }

  assert {
    condition     = length(module.monitoring[0].alerts_topic_arn) == 0
    error_message = "free não cria tópico SNS nem alarmes"
  }
}

# ------------------------------------------------------------ standard sem domínio
run "standard_sem_dominio" {
  command = plan

  variables {
    deployment_profile = "standard"
    enable_budgets     = true
    alert_email        = "alertas@exemplo.test"
  }

  assert {
    condition     = length(module.network) == 1 && length(module.database) == 1 && length(module.backend) == 1
    error_message = "standard planeja network, database e backend"
  }

  assert {
    condition     = length(module.frontends) == 1 && length(module.monitoring) == 1
    error_message = "standard planeja frontends e monitoring"
  }

  assert {
    condition     = length(module.dns) == 0
    error_message = "sem domain_name não há DNS"
  }

  assert {
    condition     = length(module.backend[0].cpf_kms_alias) > 0 && module.backend[0].cpf_kms_alias == "alias/preciosas-cpf"
    error_message = "chave KMS do CPF com alias/preciosas-cpf no standard"
  }

  assert {
    condition     = module.backend[0].environment_variables["CPF_VAULT_PROVIDER"] == "kms"
    error_message = "o standard injeta CPF_VAULT_PROVIDER=kms (produção não cai para o cofre local)"
  }

  assert {
    condition     = module.backend[0].environment_variables["TRUST_PROXY_HOPS"] == "1"
    error_message = "o standard injeta TRUST_PROXY_HOPS=1 (um salto: o ALB)"
  }

  assert {
    condition     = module.backend[0].environment_variables["NODE_ENV"] == "production"
    error_message = "NODE_ENV=production no backend"
  }

  assert {
    condition     = module.backend[0].environment_variables["CUSTOMER_PURGE_ENABLED"] == "true" && module.backend[0].environment_variables["LEAD_RETENTION_ENABLED"] == "true"
    error_message = "as rotinas de purga e retenção ficam ligadas por padrão"
  }

  assert {
    condition     = module.backend[0].environment_variables["LOCATION_PLACE_INDEX"] == "preciosas-places" && length(module.location) == 1
    error_message = "o standard cria o índice do Amazon Location e injeta LOCATION_PLACE_INDEX"
  }

  assert {
    condition     = module.backend[0].environment_variables["CORS_ORIGINS"] == "https://sem-dominio.invalid"
    error_message = "sem domínio e sem origens extras, CORS_ORIGINS usa a origem .invalid (nunca vazio nem *)"
  }

  assert {
    condition     = length(module.frontends[0].app_secret_names) == 0
    error_message = "sem domínio o modo ecs não cria serviços de front-end"
  }

  assert {
    condition     = length(module.monitoring[0].budget_names) == 2
    error_message = "budgets ligados no standard"
  }
}

# ------------------------------------------------------------ standard com domínio (ecs e amplify)
run "standard_com_dominio_ecs" {
  command = plan

  variables {
    deployment_profile = "standard"
    domain_name        = "exemplo.test"
    site_enabled       = true
    frontend_hosting   = "ecs"
  }

  assert {
    condition     = length(module.dns) == 1
    error_message = "com domain_name o DNS entra no plano"
  }

  assert {
    condition     = length(module.frontends[0].ecs_service_names) == 2 && length(module.frontends[0].amplify_app_ids) == 0
    error_message = "modo ecs cria 2 serviços (admin e site) e nenhum app Amplify"
  }

  assert {
    condition     = contains(keys(module.frontends[0].app_environment_names["site"]), "MEDIA_PUBLIC_BASE_URL")
    error_message = "a tarefa ECS do site recebe MEDIA_PUBLIC_BASE_URL"
  }

  assert {
    condition     = length(module.monitoring[0].budget_names) == 0
    error_message = "enable_budgets=false não cria orçamentos"
  }
}

run "standard_com_dominio_amplify" {
  command = plan

  variables {
    deployment_profile = "standard"
    domain_name        = "exemplo.test"
    site_enabled       = true
    frontend_hosting   = "amplify"
  }

  assert {
    condition     = length(module.frontends[0].ecr_repository_urls) == 0 && length(module.frontends[0].amplify_app_ids) == 2
    error_message = "modo amplify cria 2 apps e nenhum ECR/serviço de front-end"
  }

  assert {
    condition     = contains(keys(module.frontends[0].amplify_environment_variables["site"]), "MEDIA_PUBLIC_BASE_URL")
    error_message = "o app Amplify do site recebe MEDIA_PUBLIC_BASE_URL (next.config.ts lê no build)"
  }
}

# ------------------------------------------------------------ CORS, SITE_PROXY_SECRET, KMS e Location (com domínio)
run "standard_dominio_site_proxy_cors_kms" {
  command = plan

  variables {
    deployment_profile = "standard"
    domain_name        = "exemplo.test"
    site_enabled       = true
    frontend_hosting   = "ecs"
  }

  assert {
    condition     = module.backend[0].environment_variables["CORS_ORIGINS"] == "https://app.exemplo.test,https://exemplo.test,https://www.exemplo.test"
    error_message = "CORS_ORIGINS tem o painel (app.), o apex e o www do site"
  }

  assert {
    condition     = module.frontends[0].app_secret_names["site"] == ["SITE_PROXY_SECRET"] && length(module.frontends[0].app_secret_names["admin"]) == 0
    error_message = "só o site recebe SITE_PROXY_SECRET (o painel não)"
  }

  assert {
    condition     = module.frontends[0].app_environment_names["site"]["TRUST_PROXY_HOPS"] == "1"
    error_message = "o site usa TRUST_PROXY_HOPS=1 (só o ALB) por padrão"
  }

  assert {
    condition     = module.frontends[0].app_environment_names["site"]["NEXT_PUBLIC_SITE_URL"] == "https://exemplo.test"
    error_message = "o site recebe a URL pública"
  }

  assert {
    condition     = can(regex("/preciosas/prod/site-proxy-secret$", output.site_proxy_secret_parameter_name))
    error_message = "o parâmetro SSM do segredo do proxy do site se chama /preciosas/prod/site-proxy-secret"
  }

  # KMS do CPF: nega Encrypt/Decrypt/GenerateDataKey sem a chave de contexto "purpose" (valor livre).
  assert {
    condition = (
      jsondecode(module.backend[0].cpf_kms_key_policy).Statement[1].Effect == "Deny" &&
      jsondecode(module.backend[0].cpf_kms_key_policy).Statement[1].Condition["ForAllValues:StringNotEquals"]["kms:EncryptionContextKeys"] == ["purpose"] &&
      contains(jsondecode(module.backend[0].cpf_kms_key_policy).Statement[1].Action, "kms:Decrypt") &&
      contains(jsondecode(module.backend[0].cpf_kms_key_policy).Statement[1].Action, "kms:GenerateDataKey")
    )
    error_message = "a política da chave do CPF precisa negar sem a chave de EncryptionContext exigida"
  }

  assert {
    condition     = !strcontains(module.backend[0].cpf_kms_key_policy, "kms:EncryptionContext:")
    error_message = "a política não pode fixar o VALOR do contexto (o id da cliente varia)"
  }

  assert {
    condition     = jsondecode(module.backend[0].cpf_kms_key_policy).Statement[0].Effect == "Allow" && jsondecode(module.backend[0].cpf_kms_key_policy).Statement[0].Action == "kms:*"
    error_message = "a conta deve manter o controle por IAM na política da chave"
  }
}

run "standard_cdn_sem_site_sem_location" {
  command = plan

  variables {
    deployment_profile       = "standard"
    domain_name              = "exemplo.test"
    site_enabled             = false
    site_trust_proxy_hops    = 2
    extra_cors_origins       = ["https://cdn.exemplo.test"]
    customer_purge_enabled   = false
    lead_retention_enabled   = false
    enable_place_index       = false
    backend_trust_proxy_hops = 2
  }

  assert {
    condition     = module.backend[0].environment_variables["CORS_ORIGINS"] == "https://app.exemplo.test,https://cdn.exemplo.test"
    error_message = "sem site_enabled só o painel e as origens extras entram no CORS"
  }

  assert {
    condition     = module.backend[0].environment_variables["CUSTOMER_PURGE_ENABLED"] == "false" && module.backend[0].environment_variables["LEAD_RETENTION_ENABLED"] == "false"
    error_message = "purga e retenção desligáveis por variável"
  }

  assert {
    condition     = !contains(keys(module.backend[0].environment_variables), "LOCATION_PLACE_INDEX") && length(module.location) == 0
    error_message = "enable_place_index=false não cria o índice nem injeta a variável"
  }

  assert {
    condition     = module.backend[0].environment_variables["TRUST_PROXY_HOPS"] == "2"
    error_message = "backend_trust_proxy_hops vai para TRUST_PROXY_HOPS do backend"
  }
}

run "standard_site_atras_de_cdn" {
  command = plan

  variables {
    deployment_profile    = "standard"
    domain_name           = "exemplo.test"
    site_enabled          = true
    site_trust_proxy_hops = 2
  }

  assert {
    condition     = module.frontends[0].app_environment_names["site"]["TRUST_PROXY_HOPS"] == "2"
    error_message = "com CDN na frente do site, TRUST_PROXY_HOPS do site deve ser 2"
  }
}

# ------------------------------------------------------------ mídia (S3 + CloudFront) nos dois perfis
run "media_free" {
  command = plan

  variables {
    deployment_profile = "free"
    enable_budgets     = false
  }

  assert {
    condition     = module.media.block_public_access && module.media.sse_algorithm == "AES256"
    error_message = "bucket de mídia: bloqueio de acesso público total e SSE-S3 (AES256)"
  }

  assert {
    condition     = module.media.oac_origin_type == "s3" && module.media.oac_signing_protocol == "sigv4" && module.media.bucket_policy_count == 1
    error_message = "CloudFront acessa o bucket por OAC (s3/sigv4) com política de bucket própria"
  }

  assert {
    condition     = module.media.task_policy_count == 0 && module.media.task_policy_attachment_count == 0
    error_message = "free não tem backend: sem política IAM nem anexo"
  }
}

run "media_cors_nunca_vazio_sem_dominio" {
  command = plan

  variables {
    deployment_profile = "free"
    enable_budgets     = false
  }

  assert {
    condition     = length(module.media.cors_allowed_origins) == 1 && contains(module.media.cors_allowed_origins, "https://sem-dominio.invalid")
    error_message = "sem domínio, o CORS do bucket usa a origem .invalid (nunca lista vazia)"
  }
}

run "media_standard" {
  command = plan

  variables {
    deployment_profile = "standard"
    domain_name        = "exemplo.test"
    site_enabled       = true
  }

  assert {
    condition     = module.media.block_public_access && module.media.sse_algorithm == "AES256" && module.media.bucket_policy_count == 1
    error_message = "standard: mesmo bucket privado com SSE-S3 e política do CloudFront"
  }

  assert {
    condition     = module.media.task_policy_count == 1 && module.media.task_policy_attachment_count == 1
    error_message = "standard anexa a política IAM ao papel da tarefa do backend"
  }

  assert {
    condition = (
      length(jsondecode(module.media.task_policy_json).Statement) == 1 &&
      jsondecode(module.media.task_policy_json).Statement[0].Effect == "Allow" &&
      toset(jsondecode(module.media.task_policy_json).Statement[0].Action) == toset(["s3:PutObject", "s3:DeleteObject"]) &&
      length(jsondecode(module.media.task_policy_json).Statement[0].Resource) == 2 &&
      endswith(jsondecode(module.media.task_policy_json).Statement[0].Resource[0], "/product-models/*") &&
      endswith(jsondecode(module.media.task_policy_json).Statement[0].Resource[1], "/campaigns/*")
    )
    error_message = "a política IAM só permite s3:PutObject e s3:DeleteObject em product-models/* e campaigns/*"
  }

  assert {
    condition     = module.backend[0].environment_variables["MEDIA_REGION"] == "us-east-2" && contains(keys(module.backend[0].environment_variables), "MEDIA_BUCKET") && contains(keys(module.backend[0].environment_variables), "MEDIA_PUBLIC_BASE_URL")
    error_message = "o backend recebe MEDIA_BUCKET, MEDIA_REGION e MEDIA_PUBLIC_BASE_URL"
  }

  assert {
    condition     = contains(module.media.cors_allowed_origins, "https://app.exemplo.test") && contains(module.media.cors_allowed_origins, "https://exemplo.test")
    error_message = "o CORS do bucket usa as origens do painel e do site"
  }
}

run "trust_proxy_hops_invalido" {
  command = plan

  variables {
    deployment_profile    = "standard"
    site_trust_proxy_hops = 0
  }

  expect_failures = [var.site_trust_proxy_hops]
}

run "cors_proibe_curinga" {
  command = plan

  variables {
    extra_cors_origins = ["*"]
  }

  expect_failures = [var.extra_cors_origins]
}
