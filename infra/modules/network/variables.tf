variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "vpc_cidr" {
  description = "CIDR da VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "app_port" {
  description = "Porta do backend (PORT, padrão 3000 em backend/src/shared/config/app-config.service.ts)."
  type        = number
  default     = 3000
}

variable "enable_flow_logs" {
  description = "Liga os flow logs da VPC (desligado por padrão, custo de ingestão no CloudWatch)."
  type        = bool
  default     = false
}

variable "flow_logs_retention_days" {
  description = "Retenção do grupo de log dos flow logs, em dias."
  type        = number
  default     = 30
}
