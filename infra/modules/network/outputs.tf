output "public_subnet_ids" {
  description = "IDs das subnets públicas."
  value       = aws_subnet.public[*].id

  # Quem usa a subnet precisa da rota para a internet já no primeiro boot.
  depends_on = [aws_route_table_association.public]
}

output "private_subnet_ids" {
  description = "IDs das subnets privadas (RDS)."
  value       = aws_subnet.private[*].id
}

output "app_security_group_id" {
  description = "SG da instância da aplicação."
  value       = aws_security_group.app.id

  # Idem para a saída HTTPS.
  depends_on = [aws_vpc_security_group_egress_rule.app_https]
}

output "db_security_group_id" {
  description = "SG do RDS."
  value       = aws_security_group.db.id
}
