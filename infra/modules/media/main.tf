# Mídia do catálogo: imagens originais em S3 privado, servidas só pelo CloudFront (OAC).
# O painel envia direto ao S3 por POST pré-assinado (o backend assina); o recorte 3:4 é feito na exibição.
# Custo ≈ zero no uso de uma loja pequena (S3 + CloudFront, dentro do free tier).

data "aws_caller_identity" "current" {}

locals {
  bucket_name = "${var.name_prefix}-media-${data.aws_caller_identity.current.account_id}"
  # Fotos de peça e imagens de campanha: mesmo bucket, mesma política de envio e cache.
  prefixes = ["product-models", "campaigns"]
  attach   = var.task_role_name != ""
}

resource "aws_s3_bucket" "media" {
  #checkov:skip=CKV_AWS_144:sem replicação entre regiões (custo)
  #checkov:skip=CKV_AWS_18:sem log de acesso (custo e bucket adicional); a leitura pública passa só pelo CloudFront
  #checkov:skip=CKV_AWS_21:sem versionamento (custo): as chaves são UUIDs e nunca são sobrescritas
  #checkov:skip=CKV_AWS_145:criptografia AES256 (sem KMS próprio, custo)
  #checkov:skip=CKV2_AWS_62:nada consome eventos deste bucket
  bucket = local.bucket_name
}

resource "aws_s3_bucket_public_access_block" "media" {
  bucket                  = aws_s3_bucket.media.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "media" {
  bucket = aws_s3_bucket.media.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "media" {
  bucket = aws_s3_bucket.media.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Envios interrompidos não ficam ocupando (e cobrando) espaço.
resource "aws_s3_bucket_lifecycle_configuration" "media" {
  bucket = aws_s3_bucket.media.id

  rule {
    id     = "abortar-envios-incompletos"
    status = "Enabled"

    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "media" {
  bucket = aws_s3_bucket.media.id

  cors_rule {
    allowed_methods = ["POST", "PUT", "GET", "HEAD"]
    allowed_origins = var.allowed_origins
    allowed_headers = ["*"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

resource "aws_cloudfront_origin_access_control" "media" {
  name                              = "${var.name_prefix}-media"
  description                       = "Acesso do CloudFront ao bucket de mídia"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# Chaves são UUIDs imutáveis (nunca sobrescritas): cache longo é seguro.
resource "aws_cloudfront_cache_policy" "media_long" {
  name        = "${var.name_prefix}-media-long"
  comment     = "Cache longo para product-models/* e campaigns/*"
  min_ttl     = 86400
  default_ttl = 31536000
  max_ttl     = 31536000

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true

    cookies_config {
      cookie_behavior = "none"
    }
    headers_config {
      header_behavior = "none"
    }
    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

# Política gerenciada CachingOptimized.
data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# Política gerenciada SecurityHeadersPolicy (nosniff, HSTS etc.), sem custo.
data "aws_cloudfront_response_headers_policy" "security" {
  name = "Managed-SecurityHeadersPolicy"
}

resource "aws_cloudfront_distribution" "media" {
  #checkov:skip=CKV_AWS_68:sem WAF (custo; regra do projeto)
  #checkov:skip=CKV2_AWS_47:sem WAF (custo); a origem é um S3, sem Java/Log4j
  #checkov:skip=CKV_AWS_86:sem log de acesso (custo e bucket adicional); são imagens públicas
  #checkov:skip=CKV_AWS_174:o certificado padrão *.cloudfront.net não permite escolher a versão mínima do TLS
  #checkov:skip=CKV2_AWS_42:usa o domínio *.cloudfront.net; sem domínio próprio para a mídia
  #checkov:skip=CKV_AWS_305:só serve imagens; não há página inicial
  #checkov:skip=CKV_AWS_310:origem única (S3); segunda origem exigiria réplica do bucket (custo)
  #checkov:skip=CKV_AWS_374:catálogo público, sem restrição por país
  enabled         = true
  comment         = "${var.name_prefix} mídia do catálogo"
  price_class     = "PriceClass_All" # as classes menores não incluem a América do Sul
  http_version    = "http2and3"
  is_ipv6_enabled = true

  origin {
    domain_name              = aws_s3_bucket.media.bucket_regional_domain_name
    origin_id                = "media-s3"
    origin_access_control_id = aws_cloudfront_origin_access_control.media.id
  }

  default_cache_behavior {
    target_origin_id       = "media-s3"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = data.aws_cloudfront_cache_policy.optimized.id

    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security.id
  }

  dynamic "ordered_cache_behavior" {
    for_each = local.prefixes

    content {
      path_pattern           = "${ordered_cache_behavior.value}/*"
      target_origin_id       = "media-s3"
      viewer_protocol_policy = "redirect-to-https"
      allowed_methods        = ["GET", "HEAD", "OPTIONS"]
      cached_methods         = ["GET", "HEAD"]
      compress               = true
      cache_policy_id        = aws_cloudfront_cache_policy.media_long.id

      response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security.id
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# Leitura só pelo CloudFront desta distribuição (OAC); nenhum acesso público.
resource "aws_s3_bucket_policy" "media" {
  bucket = aws_s3_bucket.media.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowCloudFrontRead"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.media.arn}/*"
      Condition = {
        StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.media.arn }
      }
    }]
  })

  depends_on = [aws_s3_bucket_public_access_block.media]
}

# Backend: só grava e apaga em product-models/* e campaigns/* (nunca lê, lista nem muda política).
resource "aws_iam_policy" "task" {
  count = local.attach ? 1 : 0

  name        = "${var.name_prefix}-media-write"
  description = "PutObject/DeleteObject em product-models/* e campaigns/* do bucket de mídia"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:PutObject", "s3:DeleteObject"]
      Resource = [for p in local.prefixes : "arn:aws:s3:::${local.bucket_name}/${p}/*"]
    }]
  })
}

resource "aws_iam_role_policy_attachment" "task" {
  count = local.attach ? 1 : 0

  role       = var.task_role_name
  policy_arn = aws_iam_policy.task[0].arn
}
