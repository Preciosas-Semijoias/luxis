output "vpc_id" {
  description = "ID da VPC."
  value       = aws_vpc.main.id
}

output "public_subnet_ids" {
  description = "IDs das subnets públicas (ALB e tarefas)."
  value       = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  description = "IDs das subnets privadas (RDS)."
  value       = aws_subnet.private[*].id
}

output "alb_security_group_id" {
  description = "SG do ALB."
  value       = aws_security_group.alb.id
}

output "app_security_group_id" {
  description = "SG das tarefas ECS."
  value       = aws_security_group.app.id
}

output "db_security_group_id" {
  description = "SG do RDS."
  value       = aws_security_group.db.id
}
