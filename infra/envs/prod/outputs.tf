output "app_public_ip" {
  description = "Elastic IP da instância (vazio no free)."
  value       = local.is_standard ? module.app_host[0].public_ip : ""
}

output "app_instance_id" {
  description = "ID da instância (vazio no free)."
  value       = local.is_standard ? module.app_host[0].instance_id : ""
}

output "config_bucket" {
  description = "Bucket com os arquivos da máquina (vazio no free)."
  value       = local.is_standard ? module.app_host[0].config_bucket : ""
}

output "name_servers" {
  description = "Servidores de nomes da zona Route 53 (vazio no free)."
  value       = local.is_standard ? module.dns[0].name_servers : []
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
  description = "Repositórios ECR do painel (preciosas-admin) e do site (preciosas-site)."
  value       = module.base.frontend_ecr_repository_urls
}

output "site_proxy_secret_parameter_name" {
  description = "Nome do parâmetro SSM do SITE_PROXY_SECRET (só o nome; o valor nunca sai do SSM). Vazio no free."
  value       = local.is_standard ? module.app_host[0].site_proxy_secret_parameter_name : ""
}

output "media_public_base_url" {
  description = "URL pública base das imagens do catálogo (CloudFront), usada pelo backend."
  value       = module.media.public_base_url
}
