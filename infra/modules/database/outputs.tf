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

output "password_parameter_arn" {
  description = "ARN do parâmetro SSM (SecureString) com a senha do banco."
  value       = aws_ssm_parameter.db_password.arn
}

output "password_parameter_name" {
  description = "Nome do parâmetro SSM com a senha do banco."
  value       = aws_ssm_parameter.db_password.name
}

output "manages_master_password" {
  description = "Se o RDS gerencia (e rotaciona) a senha. Deve ser sempre false."
  value       = coalesce(aws_db_instance.main.manage_master_user_password, false)
}

output "instance_identifier" {
  description = "Identificador da instância (dimensão dos alarmes)."
  value       = aws_db_instance.main.identifier
}

output "engine_lifecycle_support" {
  description = "Adesão ao suporte estendido (pago) do RDS. Deve ser a desligada."
  value       = aws_db_instance.main.engine_lifecycle_support
}

output "app_password_parameter_name" {
  description = "Nome do parâmetro SSM com a senha do usuário da aplicação."
  value       = aws_ssm_parameter.db_app_password.name
}
