variable "name_prefix" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "preciosas"
}

variable "data_source" {
  description = "Provedor de dados do índice: \"Esri\" (padrão) ou \"Here\". A cobertura de CEP no Brasil deve ser comparada no primeiro uso real."
  type        = string
  default     = "Esri"

  validation {
    condition     = contains(["Esri", "Here"], var.data_source)
    error_message = "data_source deve ser \"Esri\" ou \"Here\"."
  }
}

variable "intended_use" {
  description = "\"Storage\" (US$ 4,00/mil, permite gravar o resultado: o backend grava coordenadas) ou \"SingleUse\" (US$ 0,50/mil, resultado não pode ser gravado)."
  type        = string
  default     = "Storage"

  validation {
    condition     = contains(["Storage", "SingleUse"], var.intended_use)
    error_message = "intended_use deve ser \"Storage\" ou \"SingleUse\"."
  }
}
