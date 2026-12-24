variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

# ------------------------------------------------------------ rede
variable "subnet_id" {
  description = "Subnet pública da instância."
  type        = string
}

variable "security_group_id" {
  description = "SG da aplicação (saída e acesso ao banco vêm do módulo network; a entrada é criada aqui)."
  type        = string
}

# ------------------------------------------------------------ domínio e imagens
variable "domain_name" {
  description = "Domínio do projeto (api., app., apex e www.)."
  type        = string
}

variable "cors_origins" {
  description = "Origens permitidas no CORS (CORS_ORIGINS), separadas por vírgula."
  type        = string
}

variable "ecr_repository_arns" {
  description = "ARNs dos repositórios ECR que a instância pode baixar (backend, painel e site)."
  type        = list(string)
}

# ------------------------------------------------------------ banco
variable "db_host" {
  description = "Endpoint do RDS."
  type        = string
}

variable "db_port" {
  description = "Porta do RDS."
  type        = number
}

variable "db_name" {
  description = "Nome do banco."
  type        = string
}

variable "db_username" {
  description = "Usuário do banco."
  type        = string
}

variable "db_password_parameter_name" {
  description = "Nome do parâmetro SSM (SecureString) com a senha do banco."
  type        = string
}

variable "db_app_password_parameter_name" {
  description = "Nome do parâmetro SSM (SecureString) com a senha do usuário de banco da aplicação."
  type        = string
}

# ------------------------------------------------------------ segredos e integrações (módulos base, auth, email)
variable "cpf_hash_key_parameter_name" {
  description = "Nome do parâmetro SSM com a chave de hash cego do CPF."
  type        = string
}

variable "cpf_vault_key_parameter_name" {
  description = "Nome do parâmetro SSM da chave do cofre local de CPF (no standard o cofre usa o KMS)."
  type        = string
}

variable "cognito_user_pool_arn" {
  description = "ARN do user pool (escopo do cognito-idp:Admin* e do ListUsers)."
  type        = string
}

variable "cognito_user_pool_id" {
  description = "ID do user pool."
  type        = string
}

variable "cognito_issuer" {
  description = "Issuer dos tokens do Cognito."
  type        = string
}

variable "cognito_backend_client_id" {
  description = "ID do cliente preciosas-backend."
  type        = string
}

variable "cognito_backend_client_secret_parameter_name" {
  description = "Nome do parâmetro SSM com o segredo do cliente preciosas-backend."
  type        = string
}

variable "email_from" {
  description = "Remetente dos e-mails do backend (EMAIL_FROM)."
  type        = string
}

variable "ses_send_policy_arn" {
  description = "ARN da política preciosas-ses-send (módulo email)."
  type        = string
}

variable "ses_configuration_set_name" {
  description = "Nome do configuration set do SES."
  type        = string
}

variable "place_index_name" {
  description = "Nome do índice do Amazon Location (LOCATION_PLACE_INDEX). Vazio omite a variável e a permissão (o backend usa a tabela por UF)."
  type        = string
  default     = ""
}

variable "place_index_arn" {
  description = "ARN do índice do Amazon Location (geo:SearchPlaceIndexForText). Só é lido quando place_index_name não é vazio."
  type        = string
  default     = ""
}

variable "media_bucket" {
  description = "Nome do bucket S3 de mídia (MEDIA_BUCKET)."
  type        = string
}

variable "media_public_base_url" {
  description = "URL pública base das imagens, no CloudFront (MEDIA_PUBLIC_BASE_URL)."
  type        = string
}

# ------------------------------------------------------------ comportamento
variable "customer_purge_enabled" {
  description = "CUSTOMER_PURGE_ENABLED: rotina que remove contas de cliente não confirmadas há mais de 7 dias."
  type        = bool
  default     = true
}

variable "lead_retention_enabled" {
  description = "LEAD_RETENTION_ENABLED: rotina de retenção de leads (expira e apaga após o prazo da política)."
  type        = bool
  default     = true
}

variable "cpf_kms_required_context_keys" {
  description = "Chaves do EncryptionContext que a política da chave KMS do CPF exige (sem fixar valores). O backend usa \"purpose\" em toda cifra e decifra; \"customer_id\" só nas cifras novas (dados antigos decifram só com \"purpose\"), por isso não entra por padrão."
  type        = list(string)
  default     = ["purpose"]

  validation {
    condition     = length(var.cpf_kms_required_context_keys) > 0
    error_message = "Informe ao menos uma chave de contexto (lista vazia desligaria a exigência)."
  }
}
