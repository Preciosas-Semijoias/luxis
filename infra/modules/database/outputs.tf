output "endpoint" {
  description = "Endereço (host) do RDS."
  value       = aws_db_instance.main.address
}

output "port" {
  description = "Porta do RDS."
  value       = aws_db_instance.main.port
}

output "db_name" {
  description = "Nome do banco."
  value       = aws_db_instance.main.db_name
}

output "master_username" {
  description = "Usuário administrador."
  value       = aws_db_instance.main.username
}

output "master_secret_arn" {
  description = "ARN do segredo (Secrets Manager) com a senha gerenciada pelo RDS."
  value       = aws_db_instance.main.master_user_secret[0].secret_arn
}

output "instance_identifier" {
  description = "Identificador da instância (dimensão dos alarmes)."
  value       = aws_db_instance.main.identifier
}
