# Estado remoto no S3 com trava nativa (sem DynamoDB). O bucket entra por -backend-config:
#   terraform init -backend-config=backend.hcl   (copie backend.hcl.example; backend.hcl é ignorado pelo git)
terraform {
  backend "s3" {
    key          = "prod/terraform.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}
