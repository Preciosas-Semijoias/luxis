output "ecr_repository_url" {
  description = "URL do repositório ECR do backend."
  value       = aws_ecr_repository.backend.repository_url
}

output "ecr_repository_arn" {
  description = "ARN do repositório ECR do backend."
  value       = aws_ecr_repository.backend.arn
}

output "backend_log_group_name" {
  description = "Grupo de log do backend."
  value       = aws_cloudwatch_log_group.backend.name
}

output "migrations_log_group_name" {
  description = "Grupo de log das migrações."
  value       = aws_cloudwatch_log_group.migrations.name
}

output "cpf_vault_key_parameter_arn" {
  description = "ARN do parâmetro SSM da chave do cofre de CPF."
  value       = aws_ssm_parameter.cpf_vault_key.arn
}

output "cpf_hash_key_parameter_arn" {
  description = "ARN do parâmetro SSM da chave de hash de CPF."
  value       = aws_ssm_parameter.cpf_hash_key.arn
}
