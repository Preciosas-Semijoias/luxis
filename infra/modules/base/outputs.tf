output "ecr_repository_url" {
  description = "URL do repositório ECR do backend."
  value       = aws_ecr_repository.backend.repository_url
}

output "ecr_repository_arns" {
  description = "ARNs dos três repositórios ECR (backend, painel e site)."
  value       = concat([aws_ecr_repository.backend.arn], [for r in aws_ecr_repository.frontends : r.arn])
}

output "ecr_repository_names" {
  description = "Nomes dos três repositórios ECR."
  value       = concat([aws_ecr_repository.backend.name], [for r in aws_ecr_repository.frontends : r.name])
}

output "frontend_ecr_repository_urls" {
  description = "URLs dos repositórios ECR do painel (admin) e do site."
  value       = { for k, r in aws_ecr_repository.frontends : k => r.repository_url }
}

output "cpf_vault_key_parameter_name" {
  description = "Nome do parâmetro SSM da chave do cofre de CPF."
  value       = aws_ssm_parameter.cpf_vault_key.name
}

output "cpf_hash_key_parameter_name" {
  description = "Nome do parâmetro SSM da chave de hash de CPF."
  value       = aws_ssm_parameter.cpf_hash_key.name
}
