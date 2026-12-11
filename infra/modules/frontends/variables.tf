variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "frontend_hosting" {
  description = "Hospedagem dos front-ends: \"amplify\" (Amplify Hosting SSR) ou \"ecs\" (plano B do risco R1: contêineres no cluster do backend, regras por host no ALB)."
  type        = string
  default     = "ecs"

  validation {
    condition     = contains(["amplify", "ecs"], var.frontend_hosting)
    error_message = "frontend_hosting deve ser \"amplify\" ou \"ecs\"."
  }
}

variable "site_enabled" {
  description = "Cria também o site institucional (preciosas-site)."
  type        = bool
  default     = false
}

variable "domain_name" {
  description = "Domínio do projeto (admin em app.<dominio>, site no apex e www). No modo ecs, vazio não cria os serviços (sem host não há regra de roteamento)."
  type        = string
  default     = ""
}

variable "backend_url" {
  description = "URL pública do backend (BACKEND_URL / NEXT_PUBLIC_API_URL)."
  type        = string
  default     = ""
}

# ------------------------------------------------------------ Amplify
variable "github_repository" {
  description = "Repositório GitHub (dono/nome) conectado ao Amplify."
  type        = string
  default     = "Preciosas-Semijoias/luxis"
}

variable "github_access_token" {
  description = "Token do GitHub para o Amplify. Sensível; entra fora do repositório (TF_VAR_github_access_token ou tfvars local ignorado pelo git). Vazio: o app é criado sem conexão com o repositório."
  type        = string
  default     = ""
  sensitive   = true
}

variable "branch_name" {
  description = "Branch implantada pelo Amplify."
  type        = string
  default     = "main"
}

variable "enable_auto_build" {
  description = "Build automático a cada push na branch (desligado até decisão)."
  type        = bool
  default     = false
}

# ------------------------------------------------------------ ECS (plano B)
variable "cluster_arn" {
  description = "ARN do cluster ECS (módulo backend)."
  type        = string
  default     = ""
}

variable "listener_arn" {
  description = "Listener do ALB onde entram as regras por host."
  type        = string
  default     = ""
}

variable "vpc_id" {
  description = "ID da VPC."
  type        = string
  default     = ""
}

variable "public_subnet_ids" {
  description = "Subnets públicas das tarefas."
  type        = list(string)
  default     = []
}

variable "app_security_group_id" {
  description = "SG das tarefas (porta app_port só a partir do ALB)."
  type        = string
  default     = ""
}

variable "app_port" {
  description = "Porta dos contêineres Next.js."
  type        = number
  default     = 3000
}

variable "image_tag" {
  description = "Tag das imagens dos front-ends."
  type        = string
  default     = "bootstrap"
}

variable "log_retention_days" {
  description = "Retenção dos logs dos front-ends, em dias."
  type        = number
  default     = 30
}

variable "cpu" {
  description = "CPU de cada tarefa de front-end."
  type        = number
  default     = 256
}

variable "memory" {
  description = "Memória de cada tarefa de front-end (MB)."
  type        = number
  default     = 512
}

variable "site_proxy_secret_enabled" {
  description = "Injeta SITE_PROXY_SECRET (SSM) no site (modo ecs). Booleano separado do ARN porque o ARN só é conhecido após o apply. false: o site sobe sem o segredo (recurso desligado; os limites por IP valem para o site inteiro)."
  type        = bool
  default     = false
}

variable "site_proxy_secret_parameter_arn" {
  description = "ARN do parâmetro SSM SITE_PROXY_SECRET (módulo backend). Obrigatório quando site_proxy_secret_enabled = true."
  type        = string
  default     = ""
}

variable "site_trust_proxy_hops" {
  description = "TRUST_PROXY_HOPS do site: saltos de proxy confiáveis à frente dele. 1 = só o ALB; 2 ou mais se houver CDN (CloudFront etc.) na frente do site."
  type        = number
  default     = 1

  validation {
    condition     = var.site_trust_proxy_hops >= 1 && floor(var.site_trust_proxy_hops) == var.site_trust_proxy_hops
    error_message = "site_trust_proxy_hops deve ser um inteiro >= 1."
  }
}

variable "media_public_base_url" {
  description = "URL pública base das imagens (saída public_base_url do módulo media). O site a lê no build (next/image) e no servidor."
  type        = string
  default     = ""
}
