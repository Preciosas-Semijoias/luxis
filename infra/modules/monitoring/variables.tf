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
  description = "Cria os AWS Budgets (limites em budget_limits_usd). Nunca cria budget actions."
  type        = bool
  default     = false
}

variable "budget_limits_usd" {
  description = "Limites mensais dos orçamentos, em US$."
  type        = list(number)
  default     = [20, 45, 90]
}

variable "cost_ceiling_usd" {
  description = "Teto mensal do projeto, em US$. O orçamento com este limite só avisa em 100% (real e previsto)."
  type        = number
  default     = 45
}

# Dimensões dos alarmes (vazias quando enable_alarms = false).
variable "instance_id" {
  description = "ID da instância EC2 da aplicação."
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
