output "index_name" {
  description = "Nome do índice (LOCATION_PLACE_INDEX)."
  value       = aws_location_place_index.main.index_name
}

output "index_arn" {
  description = "ARN do índice (permissão geo:SearchPlaceIndexForText do backend)."
  value       = aws_location_place_index.main.index_arn
}
