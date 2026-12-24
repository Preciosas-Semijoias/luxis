output "alerts_topic_arn" {
  description = "ARN do tópico SNS de alertas (vazio sem alarmes)."
  value       = try(aws_sns_topic.alerts[0].arn, "")
}

output "budget_names" {
  description = "Nomes dos orçamentos criados."
  value       = [for b in aws_budgets_budget.monthly : b.name]
}

output "budget_alerts" {
  description = "Nome do orçamento => avisos (tipo e percentual)."
  value       = { for b in aws_budgets_budget.monthly : b.name => [for n in b.notification : "${n.notification_type} ${n.threshold}%"] }
}

output "budgets_include_credit" {
  description = "Se algum orçamento desconta o crédito promocional. Deve ser false (ver o recurso)."
  value       = anytrue([for b in aws_budgets_budget.monthly : one(b.cost_types).include_credit])
}

locals {
  metric_alarms = concat(
    aws_cloudwatch_metric_alarm.instance_status,
    aws_cloudwatch_metric_alarm.instance_reboot,
    aws_cloudwatch_metric_alarm.instance_cpu,
    aws_cloudwatch_metric_alarm.instance_cpu_credits,
    aws_cloudwatch_metric_alarm.instance_memory,
    aws_cloudwatch_metric_alarm.instance_disk,
    aws_cloudwatch_metric_alarm.rds_free_storage,
    aws_cloudwatch_metric_alarm.rds_connections,
    aws_cloudwatch_metric_alarm.rds_cpu_surplus,
  )
}

output "alarm_names" {
  description = "Nomes dos alarmes criados (vazio sem alarmes)."
  value       = [for a in local.metric_alarms : a.alarm_name]
}

output "alarm_metric_names" {
  description = "Nome do alarme => métrica observada."
  value       = { for a in local.metric_alarms : a.alarm_name => a.metric_name }
}

output "alarm_thresholds" {
  description = "Nome do alarme => limite."
  value       = { for a in local.metric_alarms : a.alarm_name => a.threshold }
}

output "alerts_topic_encrypted" {
  description = "Se o tópico de alertas usa chave KMS. Deve ser false (ver o recurso)."
  value       = anytrue([for t in aws_sns_topic.alerts : coalesce(t.kms_master_key_id, "none") != "none"])
}
