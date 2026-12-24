variable "aws_region" {
  description = "Região AWS do estado e dos recursos de bootstrap."
  type        = string
  default     = "us-east-2"
}

variable "github_repositories" {
  description = "Repositórios GitHub (dono/nome) autorizados a assumir o papel de deploy via OIDC, só por um job do Environment production na main. Por padrão, só o da marca, que constrói as imagens."
  type        = list(string)
  default     = ["Preciosas-Semijoias/luxis"]

  validation {
    condition     = length(var.github_repositories) > 0
    error_message = "Informe ao menos um repositório."
  }
}

variable "state_bucket_name" {
  description = "Nome do bucket de estado. Vazio gera preciosas-tfstate-<sufixo aleatório>."
  type        = string
  default     = ""
}
