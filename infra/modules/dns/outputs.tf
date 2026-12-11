output "zone_id" {
  description = "ID da zona Route 53."
  value       = aws_route53_zone.main.zone_id
}

output "name_servers" {
  description = "Servidores de nomes a configurar no registrador do domínio."
  value       = aws_route53_zone.main.name_servers
}

output "certificate_arn" {
  description = "ARN do certificado ACM já validado (usado pelo listener 443 do ALB)."
  value       = aws_acm_certificate_validation.main.certificate_arn
}
