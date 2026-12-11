output "state_bucket_name" {
  description = "Bucket de estado remoto (vai no backend.hcl de envs/prod)."
  value       = aws_s3_bucket.state.bucket
}

output "github_actions_role_arn" {
  description = "ARN do papel assumido pelo GitHub Actions via OIDC."
  value       = aws_iam_role.github_actions.arn
}
