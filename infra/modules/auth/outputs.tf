output "user_pool_id" {
  description = "ID do user pool de clientes."
  value       = aws_cognito_user_pool.customers.id
}

output "user_pool_arn" {
  description = "ARN do user pool de clientes."
  value       = aws_cognito_user_pool.customers.arn
}

output "issuer" {
  description = "Issuer dos tokens (iss) do pool."
  value       = "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com/${aws_cognito_user_pool.customers.id}"
}

output "backend_client_id" {
  description = "ID do cliente preciosas-backend (BFF)."
  value       = aws_cognito_user_pool_client.backend.id
}

output "app_client_id" {
  description = "ID do cliente preciosas-app (app futuro)."
  value       = aws_cognito_user_pool_client.app.id
}

output "backend_client_secret_parameter_name" {
  description = "Nome do parâmetro SSM com o segredo do cliente preciosas-backend."
  value       = aws_ssm_parameter.backend_client_secret.name
}

output "email_sending_account" {
  description = "DEVELOPER = envia pelo SES; COGNITO_DEFAULT = remetente padrão do Cognito."
  value       = one(aws_cognito_user_pool.customers.email_configuration).email_sending_account
}
