# Monitoramento: SNS + alarmes do CloudWatch (só no standard) e AWS Budgets (por enable_budgets).
# Nunca criamos "budget actions": o orçamento só avisa por e-mail, não age sobre recursos.

locals {
  alarms    = var.enable_alarms
  has_email = var.alert_email != ""

  # (percentual, tipo) de cada notificação dos orçamentos. O do teto só avisa em 100%: o gasto normal passa
  # de 50% dele todo mês.
  budget_notifications = [
    { threshold = 50, type = "ACTUAL" },
    { threshold = 80, type = "ACTUAL" },
    { threshold = 100, type = "ACTUAL" },
    { threshold = 100, type = "FORECASTED" },
  ]
  budgets = var.enable_budgets ? {
    for v in var.budget_limits_usd : tostring(v) => {
      limit         = v
      notifications = [for n in local.budget_notifications : n if v != var.cost_ceiling_usd || n.threshold == 100]
    }
  } : {}
}

# ------------------------------------------------------------ SNS
# Sem cifragem: o CloudWatch não consegue publicar em tópico cifrado com alias/aws/sns, e uma CMK custaria
# ~US$ 1/mês. As mensagens levam só nome e estado de alarme.
resource "aws_sns_topic" "alerts" {
  #checkov:skip=CKV_AWS_26:alias/aws/sns impede o CloudWatch de publicar; sem CMK (custo); sem dado sensivel
  count = local.alarms ? 1 : 0

  name = "${var.name_prefix}-alerts"
}

resource "aws_sns_topic_subscription" "email" {
  count = local.alarms && local.has_email ? 1 : 0

  topic_arn = aws_sns_topic.alerts[0].arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# ------------------------------------------------------------ alarmes da instância
data "aws_region" "current" {}

# A ação de recuperação do EC2 só é aceita em StatusCheckFailed_System (falha do hardware/host da AWS).
resource "aws_cloudwatch_metric_alarm" "instance_status" {
  count = local.alarms ? 1 : 0

  alarm_name        = "${var.name_prefix}-instancia-status"
  alarm_description = "Falha na verificacao de status do sistema; a AWS recupera a instancia"
  namespace         = "AWS/EC2"
  metric_name       = "StatusCheckFailed_System"
  statistic         = "Maximum"
  period            = 60
  # 2 aqui e 3 no de reinício: a AWS recomenda períodos diferentes para recuperar e reiniciar não disputarem.
  evaluation_periods  = 2
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  dimensions          = { InstanceId = var.instance_id }
  alarm_actions = [
    "arn:aws:automate:${data.aws_region.current.region}:ec2:recover",
    aws_sns_topic.alerts[0].arn,
  ]
  ok_actions = [aws_sns_topic.alerts[0].arn]
}

# Falha da instância (SO travado, rede do convidado): só a reinicialização resolve.
resource "aws_cloudwatch_metric_alarm" "instance_reboot" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-instancia-reinicio"
  alarm_description   = "Falha na verificacao de status da instancia; a AWS reinicia a maquina"
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed_Instance"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  dimensions          = { InstanceId = var.instance_id }
  alarm_actions = [
    "arn:aws:automate:${data.aws_region.current.region}:ec2:reboot",
    aws_sns_topic.alerts[0].arn,
  ]
  ok_actions = [aws_sns_topic.alerts[0].arn]
}

# Créditos "standard": a t4g.small ganha 24 por hora (base de 20% de CPU). Acima da base gasta o saldo; sem
# saldo, a CPU fica presa em 20% e este alarme volta a OK. Quem mostra a lentidão é o de créditos, abaixo.
# 40% por 30 min: não dispara com um deploy e avisa bem antes de um saldo cheio (576) acabar.
resource "aws_cloudwatch_metric_alarm" "instance_cpu" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-cpu-alta"
  alarm_description   = "CPU da instancia acima de 40% por 30 min (o dobro da base): os creditos estao acabando"
  namespace           = "AWS/EC2"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 6
  threshold           = 40
  comparison_operator = "GreaterThanThreshold"
  dimensions          = { InstanceId = var.instance_id }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

# 48 créditos = 2 h de acúmulo parada, ou 30 min com as duas CPUs no máximo.
resource "aws_cloudwatch_metric_alarm" "instance_cpu_credits" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-creditos-cpu-baixos"
  alarm_description   = "Menos de 48 creditos de CPU: perto de zero a maquina fica lenta. Normal nas primeiras horas de uma instancia nova, que comeca sem creditos; o aviso de OK libera o primeiro deploy"
  namespace           = "AWS/EC2"
  metric_name         = "CPUCreditBalance"
  statistic           = "Minimum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 48
  comparison_operator = "LessThanThreshold"
  dimensions          = { InstanceId = var.instance_id }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

# Memória e disco vêm do agente do CloudWatch (infra/host/cloudwatch-agent.json), namespace CWAgent, só
# com a dimensão InstanceId. O agente precisa, em "metrics":
#   append_dimensions      = {"InstanceId": "${aws:InstanceId}"}
#   aggregation_dimensions = [["InstanceId"]]   (sem isto o disco sai também com path/device/fstype)
#   disk.resources         = ["/"]              (com "*" a agregação mistura os sistemas do Docker)
# Sem dado conta como alarme: cobre agente parado e configuração que não bate com as dimensões daqui.
resource "aws_cloudwatch_metric_alarm" "instance_memory" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-memoria-alta"
  alarm_description   = "Memoria da instancia acima de 85% ou agente do CloudWatch sem enviar dados"
  namespace           = "CWAgent"
  metric_name         = "mem_used_percent"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 85
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "breaching"
  dimensions          = { InstanceId = var.instance_id }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

resource "aws_cloudwatch_metric_alarm" "instance_disk" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-disco-alto"
  alarm_description   = "Disco raiz da instancia acima de 80% ou agente do CloudWatch sem enviar dados"
  namespace           = "CWAgent"
  metric_name         = "disk_used_percent"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "breaching"
  dimensions          = { InstanceId = var.instance_id }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

# ------------------------------------------------------------ alarmes do banco
resource "aws_cloudwatch_metric_alarm" "rds_free_storage" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-rds-disco-baixo"
  alarm_description   = "Menos de 2 GB livres no RDS"
  namespace           = "AWS/RDS"
  metric_name         = "FreeStorageSpace"
  statistic           = "Minimum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 2147483648
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { DBInstanceIdentifier = var.db_instance_identifier }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

resource "aws_cloudwatch_metric_alarm" "rds_connections" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-rds-conexoes-altas"
  alarm_description   = "Muitas conexoes abertas no RDS"
  namespace           = "AWS/RDS"
  metric_name         = "DatabaseConnections"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.db_connections_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { DBInstanceIdentifier = var.db_instance_identifier }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

# O RDS T4g roda sempre em "unlimited" (não há como desligar): CPU acima da base de 10% vira crédito excedente,
# e o que passar de 288 (24 h de acúmulo da db.t4g.micro) é cobrado. Avisa na metade.
resource "aws_cloudwatch_metric_alarm" "rds_cpu_surplus" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-rds-cpu-excedente"
  alarm_description   = "CPU do banco acima da base ha muito tempo: a partir de 288 creditos excedentes a AWS cobra a mais"
  namespace           = "AWS/RDS"
  metric_name         = "CPUSurplusCreditBalance"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 144
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { DBInstanceIdentifier = var.db_instance_identifier }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

# ------------------------------------------------------------ orçamentos (sem budget actions)
resource "aws_budgets_budget" "monthly" {
  for_each = local.budgets

  name         = "${var.name_prefix}-mensal-${each.key}usd"
  budget_type  = "COST"
  limit_amount = tostring(each.value.limit)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Mede o gasto antes do crédito promocional. Com ele (padrão da AWS) o total ficaria perto de zero até o
  # crédito acabar, e nenhum aviso chegaria.
  cost_types {
    include_credit = false
  }

  dynamic "notification" {
    for_each = local.has_email ? each.value.notifications : []
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value.threshold
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value.type
      subscriber_email_addresses = [var.alert_email]
    }
  }
}
