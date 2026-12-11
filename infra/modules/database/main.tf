# RDS PostgreSQL 16 do perfil standard. Senha gerenciada pelo RDS (Secrets Manager).
# prevent_destroy: voltar ao perfil free (count 1 -> 0) NÃO destrói o banco; exige ação manual consciente.

resource "aws_db_subnet_group" "main" {
  name        = "${var.name_prefix}-db"
  description = "Subnets privadas do RDS do sistema"
  subnet_ids  = var.subnet_ids
}

resource "aws_db_parameter_group" "main" {
  name        = "${var.name_prefix}-postgres16"
  family      = "postgres16"
  description = "Parametros do Postgres 16 do sistema (SSL obrigatorio)"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }

  parameter {
    name  = "log_statement"
    value = "ddl"
  }

  parameter {
    name  = "log_connections"
    value = "1"
  }

  parameter {
    name  = "log_disconnections"
    value = "1"
  }
}

resource "aws_db_instance" "main" {
  #checkov:skip=CKV_AWS_157:Multi-AZ desligado por custo (decisao registrada na spec 4.1/4.2); backup de 7 dias cobre a recuperacao
  #checkov:skip=CKV_AWS_118:Enhanced Monitoring desligado por custo; metricas padrao do CloudWatch e alarmes bastam
  #checkov:skip=CKV_AWS_353:Performance Insights desligado por custo
  #checkov:skip=CKV_AWS_354:Performance Insights desligado por custo (sem chave KMS para ele)
  identifier     = "${var.name_prefix}-db"
  engine         = "postgres"
  engine_version = "16"
  instance_class = var.instance_class

  allocated_storage = var.allocated_storage
  storage_type      = "gp3"
  storage_encrypted = true
  # Chave gerenciada pela AWS (aws/rds) quando kms_key_arn vem vazio.
  kms_key_id = var.kms_key_arn != "" ? var.kms_key_arn : null

  db_name  = var.db_name
  username = var.master_username
  port     = 5432

  # Senha gerada e guardada pelo RDS no Secrets Manager (nunca passa pelo Terraform nem pelo estado).
  manage_master_user_password = true

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [var.security_group_id]
  parameter_group_name   = aws_db_parameter_group.main.name
  publicly_accessible    = false
  multi_az               = false

  iam_database_authentication_enabled = true
  auto_minor_version_upgrade          = true
  copy_tags_to_snapshot               = true
  backup_retention_period             = 7
  deletion_protection                 = true
  skip_final_snapshot                 = false
  final_snapshot_identifier           = "${var.name_prefix}-db-final"

  performance_insights_enabled    = false
  enabled_cloudwatch_logs_exports = ["postgresql"]

  lifecycle {
    prevent_destroy = true
  }
}
