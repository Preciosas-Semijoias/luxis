variable "aws_region" {
  description = "Região AWS."
  type        = string
  default     = "us-east-2"
}

variable "deployment_profile" {
  description = "Perfil de implantação: free (somente recursos gratuitos) ou standard (produção completa, exige ordem do Gabriel)."
  type        = string
  default     = "free"

  validation {
    condition     = contains(["free", "standard"], var.deployment_profile)
    error_message = "deployment_profile deve ser \"free\" ou \"standard\"."
  }
}

variable "enable_budgets" {
  description = "Cria os AWS Budgets de alerta (módulo monitoring)."
  type        = bool
  default     = false
}

variable "domain_name" {
  description = "Domínio do projeto. Obrigatório no standard (HTTPS, DNS e e-mail dependem dele); vazio no free não cria a identidade de domínio do SES."
  type        = string
  default     = ""

  validation {
    condition     = var.deployment_profile != "standard" || var.domain_name != ""
    error_message = "O perfil standard exige domain_name."
  }
}

variable "alert_email" {
  description = "E-mail que recebe alertas de orçamento e monitoramento. Obrigatório no standard (sem ele os alarmes não chegam a ninguém)."
  type        = string
  default     = ""

  validation {
    condition     = var.deployment_profile != "standard" || var.alert_email != ""
    error_message = "O perfil standard exige alert_email."
  }
}

variable "ses_test_recipients" {
  description = "E-mails verificados para testar o SES em sandbox."
  type        = list(string)
  default     = []
}

variable "enable_flow_logs" {
  description = "Liga os flow logs da VPC (custo de ingestão; desligado por padrão)."
  type        = bool
  default     = false
}

variable "extra_cors_origins" {
  description = "Origens extras no CORS_ORIGINS do backend (além de app.<dominio>, <dominio> e www.<dominio>). Ex.: o domínio de um CDN ou de homologação. \"*\" é proibido (a API usa credenciais)."
  type        = list(string)
  default     = []

  validation {
    condition     = !contains(var.extra_cors_origins, "*")
    error_message = "extra_cors_origins não pode conter \"*\"."
  }
}

variable "customer_purge_enabled" {
  description = "CUSTOMER_PURGE_ENABLED no backend: rotina que remove contas de cliente não confirmadas há mais de 7 dias."
  type        = bool
  default     = true
}

variable "lead_retention_enabled" {
  description = "LEAD_RETENTION_ENABLED no backend: rotina de retenção de leads (expira e apaga após o prazo da política)."
  type        = bool
  default     = true
}

variable "enable_place_index" {
  description = "Cria o índice do Amazon Location e injeta LOCATION_PLACE_INDEX (só standard). false: o backend geocodifica pela tabela de capitais por UF (grosseiro)."
  type        = bool
  default     = true
}

variable "place_index_data_source" {
  description = "Provedor de dados do índice do Amazon Location: \"Esri\" ou \"Here\"."
  type        = string
  default     = "Esri"
}

variable "place_index_intended_use" {
  description = "\"Storage\" (US$ 4,00/mil buscas; permite gravar as coordenadas, que o backend grava) ou \"SingleUse\" (US$ 0,50/mil; não permite gravar)."
  type        = string
  default     = "Storage"
}
