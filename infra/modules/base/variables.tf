variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "log_retention_days" {
  description = "Retenção dos grupos de log do CloudWatch, em dias."
  type        = number
  default     = 30
}

variable "deployment_profile" {
  description = "Perfil de implantação (free ou standard), gravado no SSM."
  type        = string
}
