output "alb_dns_name" {
  description = "DNS do ALB (vazio no free)."
  value       = local.is_standard ? module.backend[0].alb_dns_name : ""
}

output "name_servers" {
  description = "Servidores de nomes da zona Route 53 (vazio sem domínio ou no free)."
  value       = local.is_standard && local.has_domain ? module.dns[0].name_servers : []
}

output "deployment_profile" {
  description = "Perfil de implantação em uso."
  value       = var.deployment_profile
}

output "ecr_repository_url" {
  description = "URL do repositório ECR do backend."
  value       = module.base.ecr_repository_url
}

output "cognito_user_pool_id" {
  description = "ID do user pool de clientes."
  value       = module.auth.user_pool_id
}

output "cognito_issuer" {
  description = "Issuer dos tokens do Cognito."
  value       = module.auth.issuer
}

output "cognito_backend_client_id" {
  description = "ID do cliente preciosas-backend."
  value       = module.auth.backend_client_id
}

output "cognito_app_client_id" {
  description = "ID do cliente preciosas-app."
  value       = module.auth.app_client_id
}

output "ses_dkim_tokens" {
  description = "Tokens DKIM do domínio (para os CNAMEs)."
  value       = module.email.dkim_tokens
}

output "ses_send_policy_arn" {
  description = "ARN da política preciosas-ses-send."
  value       = module.email.send_policy_arn
}

output "place_index_name" {
  description = "Nome do índice do Amazon Location (vazio no free ou com enable_place_index = false)."
  value       = local.is_standard && var.enable_place_index ? module.location[0].index_name : ""
}

output "frontend_ecr_repository_urls" {
  description = "Repositórios ECR dos front-ends no modo ecs (preciosas-admin, preciosas-site); vazio no free ou sem domínio."
  value       = local.is_standard ? module.frontends[0].ecr_repository_urls : {}
}

output "site_proxy_secret_parameter_name" {
  description = "Nome do parâmetro SSM do SITE_PROXY_SECRET (só o nome; o valor nunca sai do SSM). Vazio no free."
  value       = local.is_standard ? "/preciosas/prod/site-proxy-secret" : ""
}

output "media_public_base_url" {
  description = "URL pública base das imagens do catálogo (CloudFront); usar como MEDIA_PUBLIC_BASE_URL no build do site."
  value       = module.media.public_base_url
}
