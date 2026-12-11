output "dkim_tokens" {
  description = "Tokens DKIM do domínio (viram CNAMEs no módulo dns). Vazio sem domínio."
  value       = flatten(aws_sesv2_email_identity.domain[*].dkim_signing_attributes[0].tokens)
}

output "domain_identity_arn" {
  description = "ARN da identidade de domínio (vazio sem domínio)."
  value       = try(aws_sesv2_email_identity.domain[0].arn, "")
}

output "configuration_set_name" {
  description = "Nome do configuration set."
  value       = aws_sesv2_configuration_set.main.configuration_set_name
}

output "send_policy_arn" {
  description = "ARN da política IAM preciosas-ses-send."
  value       = aws_iam_policy.send.arn
}
