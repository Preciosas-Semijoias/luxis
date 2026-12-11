# Documentacao do sistema

Este diretorio concentra a documentacao tecnica e operacional do projeto.

## Guias

- [Desenvolvimento local](DEVELOPMENT.md): requisitos, instalacao, ambiente, comandos e testes.
- [Arquitetura](ARCHITECTURE.md): limites dos modulos, camadas, fluxos e responsabilidades.
- [API](API.md): Swagger, OpenAPI, autenticacao e convencoes HTTP.
- [Operacao e deploy](OPERATIONS.md): Docker, Render (descontinuado), AWS (runbook de deploy, rollback, restauracao, segredos, custo e alarmes), frontend, observabilidade e troubleshooting.
- [LGPD (rascunho, pendente de revisao juridica)](LGPD.md): mapa de dados, direitos do titular, retencao, operadores, incidentes, lacunas e pendencias.
- [Carteira de clientes (N:N compartilhada)](CARTEIRA.md): regras, visão por perfil e rastro por pedido.
- [Infraestrutura (Terraform)](../infra/README.md): perfis free/standard, modulos e decisoes.
- [Roteiro de ativacao da AWS](AWS-ATIVACAO.md): do perfil free ao standard, passo a passo (orcamentos, dominio, upgrade do plano, deploy, CI e como voltar).
- [Onboarding do frontend](../frontend/ONBOARDING.md): tour guiado e sua configuracao.
- [Utilitarios de telefone](../backend/docs/PHONE_UTILITIES.md): regras e uso dos utilitarios de telefone.
- [Nomes de bounded contexts](../backend/docs/BOUNDED_CONTEXTS_NAMES.md): convencoes de dominio.

## Planejamento (institucional, catalogo e AWS)

- [Spec](superpowers/specs/2026-12-04-institucional-catalogo-aws-design.md): desenho aprovado.
- [Plano](superpowers/plans/2026-12-04-institucional-catalogo-aws.md): tarefas, fases e portoes.
- [Estado do plano](superpowers/plans/2026-12-04-institucional-catalogo-aws.STATE.md): andamento.
- [Relatório final](superpowers/plans/2026-12-04-institucional-catalogo-aws.RELATORIO.md): entregas, verificação e pendências.

## Fontes de verdade

- Dependencias e scripts: `package.json`, `backend/package.json`, `frontend/package.json` e `site/package.json`.
- Ambiente: `backend/.env.example` e `frontend/.env.example`.
- Contrato OpenAPI: `backend/openapi.json`.
- Infraestrutura local: `docker-compose.yml`.
- Deploy: `infra/` e `.github/workflows/deploy-backend.yml` (AWS); `render.yaml` (descontinuado) e `frontend/vercel.json`.

Quando esta documentacao divergir do codigo, os arquivos de configuracao e os contratos gerados devem ser considerados a fonte primaria.
