# DNS do perfil standard: zona pública, registros A da instância e DKIM do SES.
# O certificado é emitido na própria instância (Caddy, Let's Encrypt).

resource "aws_route53_zone" "main" {
  #checkov:skip=CKV2_AWS_38:DNSSEC exige chave KMS propria (custo); fora do escopo inicial
  #checkov:skip=CKV2_AWS_39:logs de consulta DNS desligados por custo
  name    = var.domain_name
  comment = "Zona publica do sistema"
}

resource "aws_route53_record" "app" {
  #checkov:skip=CKV2_AWS_23:falso positivo: aponta para o Elastic IP criado no módulo app_host
  for_each = {
    api  = "api.${var.domain_name}"
    app  = "app.${var.domain_name}"
    apex = var.domain_name
    www  = "www.${var.domain_name}"
  }

  zone_id = aws_route53_zone.main.zone_id
  name    = each.value
  type    = "A"
  ttl     = 300
  records = [var.app_public_ip]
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
