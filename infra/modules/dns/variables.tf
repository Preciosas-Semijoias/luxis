variable "domain_name" {
  description = "Domínio do projeto."
  type        = string
}

variable "frontend_hosting" {
  description = "amplify ou ecs: define quem responde por apex, www e app."
  type        = string
  default     = "ecs"
}

variable "site_enabled" {
  description = "Cria os registros do site (apex e www) no modo ecs."
  type        = bool
  default     = false
}

variable "alb_dns_name" {
  description = "DNS do ALB."
  type        = string
}

variable "alb_zone_id" {
  description = "Zone ID do ALB."
  type        = string
}

variable "dkim_tokens" {
  description = "Tokens Easy DKIM do SES (módulo email): 3 tokens."
  type        = list(string)
}
