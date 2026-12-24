variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "task_role_name" {
  description = "Nome do papel IAM da instância, usado pelo backend (recebe PutObject/DeleteObject em product-models/* e campaigns/*). Vazio (perfil free, sem backend) não cria política nem anexo."
  type        = string
  default     = ""
}

variable "allowed_origins" {
  description = "Origens do CORS do bucket (painel admin, que envia direto por POST pré-assinado)."
  type        = list(string)

  validation {
    condition     = !contains(var.allowed_origins, "*")
    error_message = "allowed_origins não pode conter * (use as origens reais do painel)."
  }
}
