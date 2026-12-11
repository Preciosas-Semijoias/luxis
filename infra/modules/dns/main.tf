# DNS do perfil standard: zona pública, certificado ACM (validação por DNS), alias do ALB e DKIM do SES.
# Só é criado quando há domain_name (count em envs/prod).
# No modo amplify, apex/www/app são criados pelo próprio Amplify (aws_amplify_domain_association) na zona.

locals {
  # No modo ecs os front-ends respondem pelo ALB, então os nomes apontam para ele.
  frontend_alb_records = var.frontend_hosting == "ecs" ? merge(
    { app = "app.${var.domain_name}" },
    var.site_enabled ? { apex = var.domain_name, www = "www.${var.domain_name}" } : {}
  ) : {}
}

resource "aws_route53_zone" "main" {
  #checkov:skip=CKV2_AWS_38:DNSSEC exige chave KMS propria (custo); fora do escopo inicial
  #checkov:skip=CKV2_AWS_39:logs de consulta DNS desligados por custo
  name    = var.domain_name
  comment = "Zona publica do sistema"
}

# Certificado do ALB: dominio e curinga (api, app, www).
resource "aws_acm_certificate" "main" {
  domain_name               = var.domain_name
  subject_alternative_names = ["*.${var.domain_name}"]
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "acm_validation" {
  # Chaves estáticas (domínio e curinga); só os valores dependem do apply.
  for_each = toset([var.domain_name, "*.${var.domain_name}"])

  zone_id = aws_route53_zone.main.zone_id
  name    = one([for o in aws_acm_certificate.main.domain_validation_options : o.resource_record_name if o.domain_name == each.key])
  type    = one([for o in aws_acm_certificate.main.domain_validation_options : o.resource_record_type if o.domain_name == each.key])
  ttl     = 300
  records = [one([for o in aws_acm_certificate.main.domain_validation_options : o.resource_record_value if o.domain_name == each.key])]
  # Apex e curinga compartilham o mesmo registro de validacao.
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "main" {
  certificate_arn         = aws_acm_certificate.main.arn
  validation_record_fqdns = [for r in aws_route53_record.acm_validation : r.fqdn]
}

resource "aws_route53_record" "api" {
  zone_id = aws_route53_zone.main.zone_id
  name    = "api.${var.domain_name}"
  type    = "A"

  alias {
    name                   = var.alb_dns_name
    zone_id                = var.alb_zone_id
    evaluate_target_health = true
  }
}

resource "aws_route53_record" "frontend_alb" {
  for_each = local.frontend_alb_records

  zone_id = aws_route53_zone.main.zone_id
  name    = each.value
  type    = "A"

  alias {
    name                   = var.alb_dns_name
    zone_id                = var.alb_zone_id
    evaluate_target_health = true
  }
}

# Easy DKIM do SES: sempre 3 tokens.
resource "aws_route53_record" "dkim" {
  count = 3

  zone_id = aws_route53_zone.main.zone_id
  name    = "${var.dkim_tokens[count.index]}._domainkey.${var.domain_name}"
  type    = "CNAME"
  ttl     = 600
  records = ["${var.dkim_tokens[count.index]}.dkim.amazonses.com"]
}
