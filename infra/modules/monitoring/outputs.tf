output "alerts_topic_arn" {
  description = "ARN do tópico SNS de alertas (vazio sem alarmes)."
  value       = try(aws_sns_topic.alerts[0].arn, "")
}

output "budget_names" {
  description = "Nomes dos orçamentos criados."
  value       = [for b in aws_budgets_budget.monthly : b.name]
}
