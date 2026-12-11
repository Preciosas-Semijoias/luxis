variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "alert_email" {
  description = "E-mail dos alertas (SNS e Budgets). Vazio não cria assinatura nem notificações de e-mail."
  type        = string
  default     = ""
}

variable "enable_alarms" {
  description = "Cria o tópico SNS e os alarmes do CloudWatch (só no perfil standard)."
  type        = bool
  default     = false
}

variable "enable_budgets" {
  description = "Cria os AWS Budgets (US$ 20 e US$ 90 por mês). Nunca cria budget actions."
  type        = bool
  default     = false
}

variable "budget_limits_usd" {
  description = "Limites mensais dos orçamentos, em US$."
  type        = list(number)
  default     = [20, 90]
}

# Dimensões dos alarmes (vazias quando enable_alarms = false).
variable "alb_arn_suffix" {
  description = "Sufixo do ARN do ALB."
  type        = string
  default     = ""
}

variable "target_group_arn_suffix" {
  description = "Sufixo do ARN do target group do backend."
  type        = string
  default     = ""
}

variable "ecs_cluster_name" {
  description = "Nome do cluster ECS."
  type        = string
  default     = ""
}

variable "ecs_service_name" {
  description = "Nome do serviço ECS do backend."
  type        = string
  default     = ""
}

variable "db_instance_identifier" {
  description = "Identificador da instância RDS."
  type        = string
  default     = ""
}

variable "db_connections_threshold" {
  description = "Limite de conexões do alarme de DatabaseConnections (db.t4g.micro suporta ~80-100)."
  type        = number
  default     = 60
}
