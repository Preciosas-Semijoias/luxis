variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "ses_from_identity_arn" {
  description = "ARN da identidade SES usada para enviar e-mails do Cognito. Vazio usa o remetente padrão do Cognito (perfil free)."
  type        = string
  default     = ""
}

variable "ses_from_email" {
  description = "Endereço remetente (From) quando ses_from_identity_arn está preenchido."
  type        = string
  default     = ""
}
