# Índice de lugares do Amazon Location (perfil standard): geocodifica o CEP/endereço da cliente e da
# revendedora (geo:SearchPlaceIndexForText, ver backend/src/shared/infra/geocoding).
#
# Custo: sem taxa fixa, cobra só por requisição (us-east-2, tabela de preços de 2026-12-05):
#   intended_use = "SingleUse"  US$ 0,50 por mil endereços (resultado não pode ser guardado)
#   intended_use = "Storage"    US$ 4,00 por mil endereços (resultado pode ser gravado)
# O padrão é "Storage" porque o backend GRAVA as coordenadas (arredondadas a 2 casas) em users e customers; usar
# "SingleUse" nesse caso viola os termos do provedor. O backend ainda guarda cada CEP em cache por 24 h.

resource "aws_location_place_index" "main" {
  index_name  = "${var.name_prefix}-places"
  data_source = var.data_source
  description = "Geocodificação de CEP/endereço do sistema (roteamento de leads)"

  data_source_configuration {
    intended_use = var.intended_use
  }
}
