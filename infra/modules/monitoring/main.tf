# Monitoramento: SNS + alarmes do CloudWatch (só no standard) e AWS Budgets (por enable_budgets).
# Nunca criamos "budget actions": o orçamento só avisa por e-mail, não age sobre recursos.

locals {
  alarms    = var.enable_alarms
  has_email = var.alert_email != ""

  # (limite, percentual, tipo) de cada notificação dos orçamentos.
  budget_notifications = [
    { threshold = 50, type = "ACTUAL" },
    { threshold = 80, type = "ACTUAL" },
    { threshold = 100, type = "ACTUAL" },
    { threshold = 100, type = "FORECASTED" },
  ]
}

# ------------------------------------------------------------ SNS
resource "aws_sns_topic" "alerts" {
  count = local.alarms ? 1 : 0

  name              = "${var.name_prefix}-alerts"
  kms_master_key_id = "alias/aws/sns"
}

resource "aws_sns_topic_subscription" "email" {
  count = local.alarms && local.has_email ? 1 : 0

  topic_arn = aws_sns_topic.alerts[0].arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# ------------------------------------------------------------ alarmes
resource "aws_cloudwatch_metric_alarm" "alb_5xx" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-alb-5xx"
  alarm_description   = "Muitos erros 5xx devolvidos pelo ALB ou pelo backend"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 10
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { LoadBalancer = var.alb_arn_suffix }
  alarm_actions       = [aws_sns_topic.alerts[0].arn]
  ok_actions          = [aws_sns_topic.alerts[0].arn]
}

resource "aws_cloudwatch_metric_alarm" "unhealthy_hosts" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-unhealthy-hosts"
  alarm_description   = "Alvo nao saudavel no target group do backend"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "UnHealthyHostCount"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = var.target_group_arn_suffix
  }
  alarm_actions = [aws_sns_topic.alerts[0].arn]
  ok_actions    = [aws_sns_topic.alerts[0].arn]
}

resource "aws_cloudwatch_metric_alarm" "ecs_cpu" {
  count = local.alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-ecs-cpu-alta"
  alarm_description   = "CPU do servico do backend acima de 80%"
  namespace           = "AWS/ECS"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    ClusterName = var.ecs_cluster_name
    ServiceName = var.ecs_service_name
  }
  alarm_actions = [aws_sns_topic.alerts[0].arn]
  ok_actions    = [aws_sns_topic.alerts[0].arn]
}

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

# ------------------------------------------------------------ orçamentos (sem budget actions)
resource "aws_budgets_budget" "monthly" {
  for_each = var.enable_budgets ? { for v in var.budget_limits_usd : tostring(v) => v } : {}

  name         = "${var.name_prefix}-mensal-${each.key}usd"
  budget_type  = "COST"
  limit_amount = tostring(each.value)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  dynamic "notification" {
    for_each = local.has_email ? local.budget_notifications : []
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value.threshold
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value.type
      subscriber_email_addresses = [var.alert_email]
    }
  }
}
