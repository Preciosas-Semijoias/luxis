variable "aws_region" {
  description = "Região AWS do estado e dos recursos de bootstrap."
  type        = string
  default     = "us-east-2"
}

variable "github_repository" {
  description = "Repositório GitHub (dono/nome) autorizado a assumir o papel de CI via OIDC."
  type        = string
  default     = "Preciosas-Semijoias/luxis"
}

variable "state_bucket_name" {
  description = "Nome do bucket de estado. Vazio gera preciosas-tfstate-<sufixo aleatório>."
  type        = string
  default     = ""
}
