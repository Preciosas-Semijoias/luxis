# Testes dos perfis sem tocar a AWS (command = plan + providers simulados).
#   terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod test
# Critério: no free nada de rede/banco/EC2/Route53/KMS/budget; no standard eles entram no plano.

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
    condition     = length(module.network) == 0 && length(module.database) == 0 && length(module.app_host) == 0
    error_message = "free não pode planejar network, database nem app_host"
  }

  assert {
    condition     = length(module.dns) == 0 && length(module.monitoring) == 0
    error_message = "free não pode planejar dns nem monitoring (sem budgets)"
  }

  assert {
    condition     = length(module.location) == 0
    error_message = "free não pode planejar o índice do Amazon Location"
  }

  assert {
    condition     = module.auth.email_sending_account == "COGNITO_DEFAULT"
    error_message = "free usa o remetente padrão do Cognito, mesmo com domínio"
  }

  assert {
    condition     = toset(module.base.ecr_repository_names) == toset(["preciosas-backend", "preciosas-admin", "preciosas-site"])
    error_message = "os três repositórios ECR ficam no módulo base, nos dois perfis"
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
    condition     = length(module.monitoring) == 1 && length(module.app_host) == 0 && length(module.database) == 0
    error_message = "free com budgets cria só o monitoring"
  }

  assert {
    condition     = toset(module.monitoring[0].budget_names) == toset(["preciosas-mensal-20usd", "preciosas-mensal-45usd", "preciosas-mensal-90usd"])
    error_message = "esperados 3 orçamentos: US$ 20, US$ 45 (o teto do projeto) e US$ 90"
  }

  assert {
    condition     = toset(module.monitoring[0].budget_alerts["preciosas-mensal-45usd"]) == toset(["ACTUAL 100%", "FORECASTED 100%"])
    error_message = "o orçamento do teto só avisa quando ele é (ou vai ser) ultrapassado, não no gasto normal"
  }

  assert {
    condition     = module.monitoring[0].budgets_include_credit == false
    error_message = "o crédito promocional zeraria o gasto visto pelo orçamento e nenhum aviso chegaria"
  }

  assert {
    condition     = length(module.monitoring[0].alerts_topic_arn) == 0
    error_message = "free não cria tópico SNS nem alarmes"
  }

  assert {
    condition     = length(module.monitoring[0].alarm_names) == 0
    error_message = "free não planeja alarme nenhum"
  }
}

# ------------------------------------------------------------ standard exige domínio
run "standard_sem_dominio" {
  command = plan

  variables {
    deployment_profile = "standard"
    alert_email        = "alertas@exemplo.test"
  }

  expect_failures = [var.domain_name]
}

# ------------------------------------------------------------ standard exige quem receba os alarmes
run "standard_sem_alert_email" {
  command = plan

  variables {
    deployment_profile = "standard"
    domain_name        = "exemplo.test"
  }

  expect_failures = [var.alert_email]
}

# ------------------------------------------------------------ standard: instância única + RDS
run "standard_instancia_unica" {
  command = plan

  variables {
    deployment_profile = "standard"
    domain_name        = "exemplo.test"
    enable_budgets     = true
    alert_email        = "alertas@exemplo.test"
  }

  assert {
    condition     = length(module.network) == 1 && length(module.database) == 1 && length(module.app_host) == 1 && length(module.dns) == 1 && length(module.monitoring) == 1
    error_message = "standard planeja network, database, app_host, dns e monitoring"
  }

  assert {
    condition     = module.app_host[0].instance_type == "t4g.small"
    error_message = "a instância é t4g.small"
  }

  assert {
    condition     = module.app_host[0].metadata_hop_limit == 2
    error_message = "limite de saltos 2: o backend em contêiner precisa alcançar os metadados"
  }

  assert {
    condition     = module.app_host[0].metadata_http_tokens == "required"
    error_message = "IMDSv2 é obrigatório"
  }

  assert {
    condition     = module.app_host[0].open_ports == [80, 443]
    error_message = "a internet só entra por 80 e 443 (sem SSH)"
  }

  assert {
    condition     = module.app_host[0].role_name == "preciosas-app"
    error_message = "o papel da instância se chama preciosas-app"
  }

  # Sem senha gerenciada pelo RDS.
  assert {
    condition     = module.database[0].manages_master_password == false
    error_message = "a senha do banco não pode ser gerenciada pelo RDS (a rotação derruba as conexões novas)"
  }

  assert {
    condition     = can(regex("db-password", module.database[0].password_parameter_name))
    error_message = "a senha do banco fica no SSM, no parâmetro db-password"
  }

  assert {
    condition     = module.app_host[0].environment_variables["DB_USER"] == "preciosas_app" && module.app_host[0].environment_variables["DB_MASTER_USER"] == module.database[0].master_username
    error_message = "a aplicação usa o usuário sem posse das tabelas; o administrador fica para a migração"
  }

  assert {
    condition = module.app_host[0].secret_parameter_names == tomap({
      DB_APP_PASSWORD               = "/preciosas/prod/db-app-password"
      DB_PASSWORD                   = "/preciosas/prod/db-password"
      JWT_SECRET                    = "/preciosas/prod/jwt-secret"
      CPF_HASH_KEY                  = "/preciosas/prod/cpf-hash-key"
      CPF_VAULT_KEY                 = "/preciosas/prod/cpf-vault-key"
      COGNITO_BACKEND_CLIENT_SECRET = "/preciosas/prod/cognito/backend-client-secret"
      SITE_PROXY_SECRET             = "/preciosas/prod/site-proxy-secret"
    })
    error_message = "cada segredo do backend aponta para o seu parâmetro do SSM"
  }

  assert {
    condition     = output.site_proxy_secret_parameter_name == "/preciosas/prod/site-proxy-secret"
    error_message = "o parâmetro SSM do segredo do proxy do site se chama /preciosas/prod/site-proxy-secret"
  }

  assert {
    condition     = module.app_host[0].cpf_kms_alias == "alias/preciosas-cpf"
    error_message = "chave KMS do CPF com alias/preciosas-cpf no standard"
  }

  assert {
    condition     = module.app_host[0].environment_variables["CPF_VAULT_PROVIDER"] == "kms"
    error_message = "o standard injeta CPF_VAULT_PROVIDER=kms (produção não cai para o cofre local)"
  }

  assert {
    condition     = module.app_host[0].environment_variables["TRUST_PROXY_HOPS"] == "1"
    error_message = "TRUST_PROXY_HOPS=1 (um salto: o Caddy)"
  }

  assert {
    condition     = module.app_host[0].environment_variables["NODE_ENV"] == "production"
    error_message = "NODE_ENV=production no backend"
  }

  assert {
    condition     = module.app_host[0].environment_variables["JWT_EXPIRATION_TIME"] == "1d"
    error_message = "Sem JWT_EXPIRATION_TIME o backend responde 500 em todo login do painel"
  }

  assert {
    condition     = module.app_host[0].environment_variables["EMAIL_RESET_PASSWORD_URL"] == "https://app.exemplo.test/reset-password"
    error_message = "o e-mail de redefinição de senha aponta para o painel"
  }

  assert {
    condition     = module.app_host[0].environment_variables["EMAIL_PROVIDER"] == "ses" && module.app_host[0].environment_variables["EMAIL_FROM"] == "nao-responda@exemplo.test"
    error_message = "o backend envia pelo SES, com o remetente do domínio"
  }

  assert {
    condition     = module.auth.email_sending_account == "DEVELOPER"
    error_message = "no standard o Cognito envia pelo SES"
  }

  assert {
    condition     = module.app_host[0].environment_variables["CORS_ORIGINS"] == "https://app.exemplo.test,https://exemplo.test,https://www.exemplo.test"
    error_message = "CORS_ORIGINS tem o painel (app.), o apex e o www do site"
  }

  assert {
    condition     = module.app_host[0].environment_variables["CUSTOMER_PURGE_ENABLED"] == "true" && module.app_host[0].environment_variables["LEAD_RETENTION_ENABLED"] == "true"
    error_message = "as rotinas de purga e retenção ficam ligadas por padrão"
  }

  assert {
    condition     = module.app_host[0].environment_variables["LOCATION_PLACE_INDEX"] == "preciosas-places" && length(module.location) == 1
    error_message = "o standard cria o índice do Amazon Location e injeta LOCATION_PLACE_INDEX"
  }

  assert {
    condition     = toset(module.dns[0].app_record_names) == toset(["api.exemplo.test", "app.exemplo.test", "exemplo.test", "www.exemplo.test"])
    error_message = "api, app, apex e www apontam para a instância"
  }

  assert {
    condition     = toset(module.monitoring[0].budget_names) == toset(["preciosas-mensal-45usd", "preciosas-mensal-90usd"])
    error_message = "no standard o gasto normal passa de US$ 20: esse orçamento avisaria todo mês"
  }

  assert {
    condition     = toset(module.monitoring[0].alarm_names) == toset(["preciosas-instancia-status", "preciosas-instancia-reinicio", "preciosas-cpu-alta", "preciosas-creditos-cpu-baixos", "preciosas-memoria-alta", "preciosas-disco-alto", "preciosas-rds-disco-baixo", "preciosas-rds-conexoes-altas", "preciosas-rds-cpu-excedente"])
    error_message = "o standard tem os alarmes da instância (status, CPU, créditos, memória, disco) e os do RDS"
  }

  assert {
    condition     = length(module.monitoring[0].alarm_names) <= 10
    error_message = "o CloudWatch só dá 10 alarmes gratuitos"
  }

  # Sem créditos a CPU da t4g.small não passa de 20%: quem acusa a lentidão é o saldo de créditos.
  assert {
    condition     = module.monitoring[0].alarm_metric_names["preciosas-creditos-cpu-baixos"] == "CPUCreditBalance" && module.monitoring[0].alarm_thresholds["preciosas-creditos-cpu-baixos"] == 48
    error_message = "o alarme de créditos dispara abaixo de 48 (2 h de acúmulo, 30 min de CPU no máximo)"
  }

  assert {
    condition     = module.monitoring[0].alarm_thresholds["preciosas-cpu-alta"] == 40
    error_message = "CPU alta é o dobro da base de 20%: gasta crédito de forma sustentada"
  }

  # O RDS T4g é sempre unlimited: o alarme vem antes dos 288 créditos em que a cobrança começa.
  assert {
    condition     = module.monitoring[0].alarm_metric_names["preciosas-rds-cpu-excedente"] == "CPUSurplusCreditBalance" && module.monitoring[0].alarm_thresholds["preciosas-rds-cpu-excedente"] == 144
    error_message = "a CPU excedente do banco precisa avisar antes de ser cobrada"
  }

  assert {
    condition     = module.database[0].engine_lifecycle_support == "open-source-rds-extended-support-disabled"
    error_message = "sem isto o RDS passa a cobrar suporte estendido sozinho quando o Postgres 16 sair do suporte padrão"
  }

  assert {
    condition     = module.monitoring[0].alarm_metric_names["preciosas-instancia-status"] == "StatusCheckFailed_System" && module.monitoring[0].alarm_metric_names["preciosas-instancia-reinicio"] == "StatusCheckFailed_Instance"
    error_message = "recuperar usa a verificação de sistema; reiniciar usa a da instância"
  }

  assert {
    condition     = module.monitoring[0].alerts_topic_encrypted == false
    error_message = "o tópico de alertas não usa alias/aws/sns: o CloudWatch não consegue publicar nele"
  }

  assert {
    condition     = module.app_host[0].cpu_credits == "standard"
    error_message = "créditos standard: no modo unlimited o excedente é cobrado e pode passar do teto de US$ 45/mês"
  }

  # Permissões do backend: só o que o SDK chama com assinatura IAM (SES e S3 vêm das políticas dos módulos).
  assert {
    condition = toset(module.app_host[0].backend_policy_actions) == toset([
      "cognito-idp:AdminGetUser", "cognito-idp:AdminDeleteUser", "cognito-idp:ListUsers",
      "kms:Decrypt", "kms:GenerateDataKey", "kms:DescribeKey",
      "geo:SearchPlaceIndexForText",
    ])
    error_message = "o papel precisa de AdminGetUser, AdminDeleteUser e ListUsers (purga de contas não confirmadas), KMS do CPF e Location"
  }

  # KMS do CPF: nega Encrypt/Decrypt/GenerateDataKey sem a chave de contexto "purpose" (valor livre).
  assert {
    condition = (
      jsondecode(module.app_host[0].cpf_kms_key_policy).Statement[1].Effect == "Deny" &&
      jsondecode(module.app_host[0].cpf_kms_key_policy).Statement[1].Condition["ForAllValues:StringNotEquals"]["kms:EncryptionContextKeys"] == ["purpose"] &&
      contains(jsondecode(module.app_host[0].cpf_kms_key_policy).Statement[1].Action, "kms:Decrypt") &&
      contains(jsondecode(module.app_host[0].cpf_kms_key_policy).Statement[1].Action, "kms:GenerateDataKey")
    )
    error_message = "a política da chave do CPF precisa negar sem a chave de EncryptionContext exigida"
  }

  assert {
    condition     = !strcontains(module.app_host[0].cpf_kms_key_policy, "kms:EncryptionContext:")
    error_message = "a política não pode fixar o VALOR do contexto (o id da cliente varia)"
  }

  assert {
    condition     = jsondecode(module.app_host[0].cpf_kms_key_policy).Statement[0].Effect == "Allow" && jsondecode(module.app_host[0].cpf_kms_key_policy).Statement[0].Action == "kms:*"
    error_message = "a conta deve manter o controle por IAM na política da chave"
  }
}

run "standard_origem_extra_sem_location" {
  command = plan

  variables {
    deployment_profile     = "standard"
    domain_name            = "exemplo.test"
    alert_email            = "alertas@exemplo.test"
    extra_cors_origins     = ["https://cdn.exemplo.test"]
    customer_purge_enabled = false
    lead_retention_enabled = false
    enable_place_index     = false
  }

  assert {
    condition     = module.app_host[0].environment_variables["CORS_ORIGINS"] == "https://app.exemplo.test,https://exemplo.test,https://www.exemplo.test,https://cdn.exemplo.test"
    error_message = "as origens extras entram no CORS depois do painel e do site"
  }

  assert {
    condition     = module.app_host[0].environment_variables["CUSTOMER_PURGE_ENABLED"] == "false" && module.app_host[0].environment_variables["LEAD_RETENTION_ENABLED"] == "false"
    error_message = "purga e retenção desligáveis por variável"
  }

  assert {
    condition     = !contains(keys(module.app_host[0].environment_variables), "LOCATION_PLACE_INDEX") && length(module.location) == 0
    error_message = "enable_place_index=false não cria o índice nem injeta a variável"
  }

  assert {
    condition     = length(module.monitoring[0].budget_names) == 0
    error_message = "enable_budgets=false não cria orçamentos"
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
    alert_email        = "alertas@exemplo.test"
  }

  assert {
    condition     = module.media.block_public_access && module.media.sse_algorithm == "AES256" && module.media.bucket_policy_count == 1
    error_message = "standard: mesmo bucket privado com SSE-S3 e política do CloudFront"
  }

  assert {
    condition     = module.media.task_policy_count == 1 && module.media.task_policy_attachment_count == 1
    error_message = "standard anexa a política IAM ao papel da instância"
  }

  assert {
    condition     = module.media.price_class == "PriceClass_All"
    error_message = "só PriceClass_All tem pontos de presença na América do Sul"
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
    condition     = module.app_host[0].environment_variables["MEDIA_REGION"] == "us-east-2" && contains(keys(module.app_host[0].environment_variables), "MEDIA_BUCKET") && contains(keys(module.app_host[0].environment_variables), "MEDIA_PUBLIC_BASE_URL")
    error_message = "o backend recebe MEDIA_BUCKET, MEDIA_REGION e MEDIA_PUBLIC_BASE_URL"
  }

  assert {
    condition     = contains(module.media.cors_allowed_origins, "https://app.exemplo.test") && contains(module.media.cors_allowed_origins, "https://exemplo.test")
    error_message = "o CORS do bucket usa as origens do painel e do site"
  }
}

run "cors_proibe_curinga" {
  command = plan

  variables {
    extra_cors_origins = ["*"]
  }

  expect_failures = [var.extra_cors_origins]
}
