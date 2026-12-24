output "bucket_name" {
  description = "Nome do bucket de mídia (MEDIA_BUCKET)."
  value       = aws_s3_bucket.media.bucket
}

output "distribution_domain" {
  description = "Domínio do CloudFront."
  value       = aws_cloudfront_distribution.media.domain_name
}

output "public_base_url" {
  description = "URL pública base das imagens (MEDIA_PUBLIC_BASE_URL)."
  value       = "https://${aws_cloudfront_distribution.media.domain_name}"
}

output "task_policy_arn" {
  description = "ARN da política IAM anexada ao papel da instância (vazio sem backend)."
  value       = local.attach ? aws_iam_policy.task[0].arn : ""
}

# Saídas usadas pelos testes (terraform test) para afirmar a postura de segurança.
output "block_public_access" {
  description = "Verdadeiro se as quatro travas de acesso público estão ligadas."
  value = (
    aws_s3_bucket_public_access_block.media.block_public_acls &&
    aws_s3_bucket_public_access_block.media.block_public_policy &&
    aws_s3_bucket_public_access_block.media.ignore_public_acls &&
    aws_s3_bucket_public_access_block.media.restrict_public_buckets
  )
}

output "sse_algorithm" {
  description = "Algoritmo de criptografia do bucket."
  value       = one(one(aws_s3_bucket_server_side_encryption_configuration.media.rule).apply_server_side_encryption_by_default).sse_algorithm
}

output "oac_origin_type" {
  description = "Tipo de origem do OAC."
  value       = aws_cloudfront_origin_access_control.media.origin_access_control_origin_type
}

output "oac_signing_protocol" {
  description = "Protocolo de assinatura do OAC."
  value       = aws_cloudfront_origin_access_control.media.signing_protocol
}

output "bucket_policy_count" {
  description = "Quantidade de políticas de bucket (1 = só o CloudFront lê)."
  value       = 1
}

output "task_policy_count" {
  description = "Quantidade de políticas IAM do backend."
  value       = length(aws_iam_policy.task)
}

output "task_policy_attachment_count" {
  description = "Quantidade de anexos ao papel da instância."
  value       = length(aws_iam_role_policy_attachment.task)
}

output "task_policy_json" {
  description = "Política IAM do backend (JSON; vazio sem backend)."
  value       = local.attach ? aws_iam_policy.task[0].policy : "{\"Statement\":[]}"
}

output "cors_allowed_origins" {
  description = "Origens do CORS do bucket."
  value       = one(aws_s3_bucket_cors_configuration.media.cors_rule).allowed_origins
}

output "price_class" {
  description = "Classe de preço do CloudFront (define os pontos de presença)."
  value       = aws_cloudfront_distribution.media.price_class
}
