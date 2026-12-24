output "zone_id" {
  description = "ID da zona Route 53."
  value       = aws_route53_zone.main.zone_id
}

output "name_servers" {
  description = "Servidores de nomes a configurar no registrador do domínio."
  value       = aws_route53_zone.main.name_servers
}

output "app_record_names" {
  description = "Nomes que apontam para a instância."
  value       = [for r in aws_route53_record.app : r.name]
}
