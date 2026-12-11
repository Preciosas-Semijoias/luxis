output "hosting" {
  description = "Hospedagem em uso (amplify ou ecs)."
  value       = var.frontend_hosting
}

output "amplify_app_ids" {
  description = "IDs dos apps Amplify por nome (admin, site). Vazio no modo ecs."
  value       = { for k, a in aws_amplify_app.this : k => a.id }
}

output "amplify_default_domains" {
  description = "Domínio padrão do Amplify por app. Vazio no modo ecs."
  value       = { for k, a in aws_amplify_app.this : k => a.default_domain }
}

output "ecr_repository_urls" {
  description = "Repositórios ECR dos front-ends (modo ecs)."
  value       = { for k, r in aws_ecr_repository.this : k => r.repository_url }
}

output "ecs_service_names" {
  description = "Serviços ECS dos front-ends (modo ecs)."
  value       = { for k, s in aws_ecs_service.this : k => s.name }
}

output "app_secret_names" {
  description = "Nomes dos segredos (SSM) injetados em cada app do modo ecs (só os nomes; os valores nunca aparecem)."
  value       = { for k, a in local.ecs_apps : k => [for sec in a.secrets : sec.name] }
}

output "app_environment_names" {
  description = "Nomes das variáveis de ambiente extras por app do modo ecs (além das comuns)."
  value       = { for k, a in local.ecs_apps : k => { for e in a.env : e.name => e.value } }
}

output "amplify_environment_variables" {
  description = "Variáveis de ambiente de cada app Amplify (modo amplify)."
  value       = { for k, a in aws_amplify_app.this : k => a.environment_variables }
}
