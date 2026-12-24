variable "domain_name" {
  description = "Domínio do projeto."
  type        = string
}

variable "app_public_ip" {
  description = "Elastic IP da instância (api, app, apex e www)."
  type        = string
}

variable "dkim_tokens" {
  description = "Tokens Easy DKIM do SES (módulo email): 3 tokens."
  type        = list(string)
}
