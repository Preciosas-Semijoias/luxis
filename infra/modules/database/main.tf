# RDS PostgreSQL 16 do perfil standard. Senha gerada pelo Terraform e guardada no SSM:
# a gerenciada pelo RDS gira a cada 7 dias e o backend só a lê ao subir.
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

resource "random_password" "db" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "db_password" {
  #checkov:skip=CKV_AWS_337:usa a chave gerenciada alias/aws/ssm (gratuita), sem CMK propria
  name  = "/${var.name_prefix}/prod/db-password"
  type  = "SecureString"
  tier  = "Standard"
  value = random_password.db.result
}

# Criado antes da instância: se o RDS criar o grupo sozinho, ele fica sem retenção.
resource "aws_cloudwatch_log_group" "postgresql" {
  #checkov:skip=CKV_AWS_158:sem KMS proprio (custo)
  #checkov:skip=CKV_AWS_338:retencao de 30 dias por custo (nao 1 ano)
  name              = "/aws/rds/instance/${var.name_prefix}-db/postgresql"
  retention_in_days = 30
}

resource "aws_db_instance" "main" {
  #checkov:skip=CKV_AWS_157:Multi-AZ desligado por custo (decisao registrada na spec 4.1/4.2); backup de 7 dias cobre a recuperacao
  #checkov:skip=CKV_AWS_118:Enhanced Monitoring desligado por custo; metricas padrao do CloudWatch e alarmes bastam
  #checkov:skip=CKV_AWS_353:Performance Insights desligado por custo
  #checkov:skip=CKV_AWS_354:Performance Insights desligado por custo (sem chave KMS para ele)
  identifier     = "${var.name_prefix}-db"
  engine         = "postgres"
  engine_version = "16"
  # O padrão da AWS inscreve o banco no suporte estendido, que passa a ser cobrado sozinho (US$ 146/mês ou
  # mais nesta classe) em 2029-03-01, fim do suporte padrão do 16. Desligado, a AWS atualiza a versão maior.
  engine_lifecycle_support = "open-source-rds-extended-support-disabled"

  instance_class = var.instance_class

  allocated_storage = var.allocated_storage
  storage_type      = "gp3"
  storage_encrypted = true
  # Chave gerenciada pela AWS (aws/rds) quando kms_key_arn vem vazio.
  kms_key_id = var.kms_key_arn != "" ? var.kms_key_arn : null

  db_name  = var.db_name
  username = var.master_username
  port     = 5432

  # Fica no estado remoto (cifrado); os consumidores leem do SSM.
  password = random_password.db.result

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

  depends_on = [aws_cloudwatch_log_group.postgresql]

  lifecycle {
    prevent_destroy = true
  }
}

# Senha do usuário da aplicação (sem posse das tabelas). Quem cria o usuário é a migração.
resource "random_password" "db_app" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "db_app_password" {
  #checkov:skip=CKV_AWS_337:usa a chave gerenciada alias/aws/ssm (gratuita), sem CMK propria
  name  = "/${var.name_prefix}/prod/db-app-password"
  type  = "SecureString"
  tier  = "Standard"
  value = random_password.db_app.result
}
