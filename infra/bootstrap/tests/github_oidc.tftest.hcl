# O que o papel do GitHub pode fazer. Providers simulados: nada toca a AWS.
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "000000000000" }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{}" }
  }
  mock_resource "aws_iam_openid_connect_provider" {
    defaults = { arn = "arn:aws:iam::000000000000:oidc-provider/token.actions.githubusercontent.com" }
  }
  mock_resource "aws_iam_policy" {
    defaults = { arn = "arn:aws:iam::000000000000:policy/preciosas-github-actions" }
  }
}

run "confianca_so_no_environment_production_da_main" {
  command = apply

  assert {
    condition = toset(one([
      for c in data.aws_iam_policy_document.github_trust.statement[0].condition :
      c.values if c.variable == "token.actions.githubusercontent.com:sub"
      ])) == toset([
      "repo:Preciosas-Semijoias/luxis:environment:production",
      "repo:Preciosas-Semijoias/luxis:environment:Production",
    ])
    error_message = "O sub tem de ser o do Environment production."
  }

  assert {
    condition = one([
      for c in data.aws_iam_policy_document.github_trust.statement[0].condition :
      c if c.variable == "token.actions.githubusercontent.com:ref"
    ]).values == tolist(["refs/heads/main"])
    error_message = "Além do environment, o ref tem de ser a main."
  }

  assert {
    condition     = alltrue([for c in data.aws_iam_policy_document.github_trust.statement[0].condition : c.test == "StringEquals"])
    error_message = "Condições da confiança sem curinga (StringEquals)."
  }
}

run "send_command_so_no_documento_proprio_e_na_instancia" {
  command = apply

  assert {
    condition = toset(flatten([
      for s in data.aws_iam_policy_document.github_actions.statement :
      s.resources if contains(s.actions, "ssm:SendCommand")
      ])) == toset([
      "arn:aws:ssm:us-east-2:000000000000:document/preciosas-deploy",
      "arn:aws:ec2:us-east-2:000000000000:instance/*",
    ])
    error_message = "SendCommand só no documento preciosas-deploy e em instâncias."
  }

  assert {
    condition = alltrue([
      for s in data.aws_iam_policy_document.github_actions.statement :
      anytrue([for c in s.condition : c.variable == "ssm:resourceTag/Name" && toset(c.values) == toset(["preciosas-app"])])
      if contains(s.actions, "ssm:SendCommand") && anytrue([for r in s.resources : strcontains(r, ":instance/")])
    ])
    error_message = "Instância só com a tag Name=preciosas-app."
  }

  assert {
    condition = alltrue(flatten([
      for s in data.aws_iam_policy_document.github_actions.statement :
      [for a in s.actions : !contains(["ssm:*", "*", "ssm:CreateDocument", "ssm:UpdateDocument", "ssm:UpdateDocumentDefaultVersion", "ssm:StartSession"], a)]
    ]))
    error_message = "O papel não pode alterar o documento nem abrir sessão."
  }
}

run "documento_so_roda_o_deploy_com_sha_validado" {
  command = apply

  assert {
    condition     = aws_ssm_document.deploy.name == "preciosas-deploy" && aws_ssm_document.deploy.document_type == "Command"
    error_message = "Documento de comando preciosas-deploy."
  }

  assert {
    condition     = join(",", keys(jsondecode(aws_ssm_document.deploy.content).parameters)) == "sha"
    error_message = "Um parâmetro só: sha."
  }

  assert {
    condition = alltrue([
      for ruim in ["main", "", "abc; reboot", "$(reboot)", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa; reboot", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"] :
      !can(regex(jsondecode(aws_ssm_document.deploy.content).parameters.sha.allowedPattern, ruim))
    ]) && can(regex(jsondecode(aws_ssm_document.deploy.content).parameters.sha.allowedPattern, "0123456789abcdef0123456789abcdef01234567"))
    error_message = "allowedPattern tem de aceitar só um SHA de 40 hexadecimais."
  }
}
