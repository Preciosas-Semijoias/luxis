output "role_name" {
  description = "Nome do papel da instância (a política de mídia se anexa a ele)."
  value       = aws_iam_role.app.name
}

output "instance_id" {
  description = "ID da instância (dimensão dos alarmes)."
  value       = aws_instance.app.id
}

output "public_ip" {
  description = "Elastic IP da instância (registros A do domínio)."
  value       = aws_eip.app.public_ip
}

output "config_bucket" {
  description = "Bucket privado com os arquivos da máquina (prefixo host/)."
  value       = aws_s3_bucket.config.bucket
}

output "cpf_kms_alias" {
  description = "Alias da chave KMS do cofre de CPF."
  value       = aws_kms_alias.cpf.name
}

output "cpf_kms_key_policy" {
  description = "Política (JSON) da chave KMS do CPF: conta por IAM + negação sem as chaves de EncryptionContext exigidas."
  value       = aws_kms_key.cpf.policy
}

output "environment_variables" {
  description = "Variáveis NÃO sensíveis do backend (nome => valor); os segredos vão por SSM e não aparecem aqui."
  value       = local.environment
}

output "secret_parameter_names" {
  description = "Variável de ambiente => nome do parâmetro SSM que guarda o segredo (só os nomes)."
  value       = tomap(local.secret_parameters)
}

output "site_proxy_secret_parameter_name" {
  description = "Nome do parâmetro SSM do SITE_PROXY_SECRET."
  value       = aws_ssm_parameter.site_proxy_secret.name
}

# Saídas usadas pelos testes (terraform test) para afirmar a postura da instância.
output "instance_type" {
  description = "Tipo da instância."
  value       = aws_instance.app.instance_type
}

output "metadata_hop_limit" {
  description = "Limite de saltos do serviço de metadados."
  value       = one(aws_instance.app.metadata_options).http_put_response_hop_limit
}

output "metadata_http_tokens" {
  description = "\"required\" = só IMDSv2."
  value       = one(aws_instance.app.metadata_options).http_tokens
}

output "open_ports" {
  description = "Portas abertas à internet."
  value       = [for r in aws_vpc_security_group_ingress_rule.public : r.from_port]
}

output "cpu_credits" {
  description = "Modo de créditos de CPU."
  value       = one(aws_instance.app.credit_specification).cpu_credits
}

# Só as ações: os ARNs são desconhecidos no plan e os testes não os enxergariam.
output "backend_policy_actions" {
  description = "Ações IAM da política do backend no papel da instância."
  value       = flatten([for s in local.backend_policy.Statement : s.Action])
}
