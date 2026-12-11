variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "domain_name" {
  description = "Domínio de envio. Vazio não cria identidade de domínio."
  type        = string
  default     = ""
}

variable "test_recipients" {
  description = "E-mails verificados para testar no sandbox do SES."
  type        = list(string)
  default     = []
}

variable "configuration_set_name" {
  description = "Nome do configuration set do SES."
  type        = string
  default     = "preciosas"
}
