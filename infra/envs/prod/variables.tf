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
  description = "Domínio do projeto. Vazio desativa DNS e identidade de domínio do SES."
  type        = string
  default     = ""
}

variable "alert_email" {
  description = "E-mail que recebe alertas de orçamento e monitoramento."
  type        = string
  default     = ""
}

variable "ses_test_recipients" {
  description = "E-mails verificados para testar o SES em sandbox."
  type        = list(string)
  default     = []
}

variable "site_enabled" {
  description = "Habilita o site institucional (frontends)."
  type        = bool
  default     = false
}

variable "github_repository" {
  description = "Repositório GitHub (dono/nome): autorizado no CI e conectado ao Amplify."
  type        = string
  default     = "Preciosas-Semijoias/luxis"
}

variable "frontend_hosting" {
  description = "Hospedagem dos front-ends no standard: \"ecs\" (padrão: Next 16 é suportado pelo Amplify, mas o Node 26 exigido pelo repositório não está confirmado; risco R1) ou \"amplify\"."
  type        = string
  default     = "ecs"

  validation {
    condition     = contains(["amplify", "ecs"], var.frontend_hosting)
    error_message = "frontend_hosting deve ser \"amplify\" ou \"ecs\"."
  }
}

variable "github_access_token" {
  description = "Token do GitHub para o Amplify (só frontend_hosting = amplify). Sensível: passe por TF_VAR_github_access_token, nunca em arquivo versionado."
  type        = string
  default     = ""
  sensitive   = true
}

variable "enable_auto_build" {
  description = "Build automático do Amplify a cada push (desligado até decisão)."
  type        = bool
  default     = false
}

variable "app_port" {
  description = "Porta do backend (e dos contêineres Next.js no modo ecs)."
  type        = number
  default     = 3000
}

variable "image_tag" {
  description = "Tag das imagens (backend e front-ends) no ECR."
  type        = string
  default     = "bootstrap"
}

variable "enable_flow_logs" {
  description = "Liga os flow logs da VPC (custo de ingestão; desligado por padrão)."
  type        = bool
  default     = false
}

variable "backend_trust_proxy_hops" {
  description = "TRUST_PROXY_HOPS do backend: saltos de proxy confiáveis à frente dele. 1 = só o ALB (o site fala com a API pelo ALB); aumente só se um CDN for posto na frente do backend. Nunca use \"true\" no backend."
  type        = number
  default     = 1

  validation {
    condition     = var.backend_trust_proxy_hops >= 1 && floor(var.backend_trust_proxy_hops) == var.backend_trust_proxy_hops
    error_message = "backend_trust_proxy_hops deve ser um inteiro >= 1."
  }
}

variable "site_trust_proxy_hops" {
  description = "TRUST_PROXY_HOPS do site (modo ecs): saltos de proxy confiáveis à frente dele. 1 = só o ALB; 2 ou mais se houver CDN (CloudFront etc.) na frente do site (cada CDN soma um salto)."
  type        = number
  default     = 1

  validation {
    condition     = var.site_trust_proxy_hops >= 1 && floor(var.site_trust_proxy_hops) == var.site_trust_proxy_hops
    error_message = "site_trust_proxy_hops deve ser um inteiro >= 1."
  }
}

variable "extra_cors_origins" {
  description = "Origens extras no CORS_ORIGINS do backend (além de app.<dominio> e, com site_enabled, <dominio> e www.<dominio>). Ex.: o domínio de um CDN ou de homologação. \"*\" é proibido (a API usa credenciais)."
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
