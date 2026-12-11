output "cluster_name" {
  description = "Nome do cluster ECS."
  value       = aws_ecs_cluster.main.name
}

output "cluster_arn" {
  description = "ARN do cluster ECS."
  value       = aws_ecs_cluster.main.arn
}

output "service_name" {
  description = "Nome do serviço do backend."
  value       = aws_ecs_service.backend.name
}

output "task_definition_arn" {
  description = "ARN da definição de tarefa do backend."
  value       = aws_ecs_task_definition.backend.arn
}

output "migrate_task_definition_arn" {
  description = "ARN da definição da tarefa avulsa de migração (run-task)."
  value       = aws_ecs_task_definition.migrate.arn
}

output "alb_arn" {
  description = "ARN do ALB."
  value       = aws_lb.main.arn
}

output "alb_arn_suffix" {
  description = "Sufixo do ARN do ALB (dimensão de alarmes)."
  value       = aws_lb.main.arn_suffix
}

output "target_group_arn_suffix" {
  description = "Sufixo do ARN do target group do backend (dimensão de alarmes)."
  value       = aws_lb_target_group.backend.arn_suffix
}

output "alb_dns_name" {
  description = "DNS do ALB."
  value       = aws_lb.main.dns_name
}

output "alb_zone_id" {
  description = "Zone ID do ALB (alias no Route 53)."
  value       = aws_lb.main.zone_id
}

output "listener_arn" {
  description = "Listener principal (443 com domínio; 80 sem domínio), onde entram as regras por host."
  value       = local.https ? aws_lb_listener.https[0].arn : aws_lb_listener.http_forward[0].arn
}

output "execution_role_arn" {
  description = "ARN do papel de execução."
  value       = aws_iam_role.execution.arn
}

output "task_role_arn" {
  description = "ARN do papel da tarefa."
  value       = aws_iam_role.task.arn
}

output "cpf_kms_key_arn" {
  description = "ARN da chave KMS do cofre de CPF."
  value       = aws_kms_key.cpf.arn
}

output "cpf_kms_alias" {
  description = "Alias da chave KMS do cofre de CPF."
  value       = aws_kms_alias.cpf.name
}

output "environment_variables" {
  description = "Variáveis NÃO sensíveis injetadas no backend (nome => valor); os segredos vão por SSM/Secrets Manager e não aparecem aqui."
  value       = { for e in local.environment : e.name => e.value }
}

output "site_proxy_secret_parameter_arn" {
  description = "ARN do parâmetro SSM SITE_PROXY_SECRET (o servidor do site o injeta como segredo)."
  value       = aws_ssm_parameter.site_proxy_secret.arn
}

output "cpf_kms_key_policy" {
  description = "Política (JSON) da chave KMS do CPF: conta por IAM + negação sem as chaves de EncryptionContext exigidas."
  value       = aws_kms_key.cpf.policy
}

output "task_role_name" {
  description = "Nome do papel da tarefa (a política de mídia se anexa a ele)."
  value       = aws_iam_role.task.name
}
