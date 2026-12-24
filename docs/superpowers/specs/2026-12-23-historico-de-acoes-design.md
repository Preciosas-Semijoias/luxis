# Histórico de ações (trilha de auditoria)

## Para quê

Responder "quem fez o quê, quando, de onde, e o que era antes" dentro do Luxis, e perceber tentativas de ataque. Quem usa: principalmente o dono do sistema e, menos, as administradoras.

## Objetivos

- Toda mudança de dado de negócio fica registrada, inclusive exclusões e o que jobs e scripts fazem.
- Eventos de acesso ficam registrados: login com sucesso e falha, logout, troca e redefinição de senha, pedido e aprovação de nova senha, acesso negado (403) e limite de tentativas (429), de equipe e de clientes.
- Tela "Histórico" dentro de Configurações, só para ADMIN.
- Uma operação ou tabela nova não fica sem registro por esquecimento.

## Não objetivos

- Desfazer ou restaurar a partir do histórico.
- Registrar leituras (quem olhou o quê).
- Alertas automáticos, CloudTrail e access log do Caddy (ficam para depois).
- Serviço novo na AWS.

## Anti-objetivos

- Guardar segredo (senha, hash, token, código do link de catálogo) ou CPF.
- Lista tão ruidosa que não se ache nada.
- Falha no histórico passar em silêncio.

## Restrições

EC2 `t4g.small` + RDS, 2 administradoras e 25 revendedoras, teto de US$ 45/mês, LGPD.

## Abordagens

1. **Cada caso de uso grava o registro.** Registro com nome de negócio e autor garantido. Mas são dezenas de pontos, muitos repositórios abrem a própria transação (o registro ficaria fora dela) e um esquecimento passa despercebido.
2. **Gatilhos no Postgres com o autor informado pela aplicação (escolhida).** O banco grava antes e depois na mesma transação, inclusive em exclusão, cascata e SQL escrito à mão. A aplicação informa autor, IP, id da requisição e nome da ação a cada conexão entregue pelo pool.
3. **Só logs no CloudWatch.** Barato, ruim de consultar, some em 30 dias.

O usuário escolheu "tabela de auditoria". A forma de gravar (2 em vez de 1) é decisão de quem desenhou e precisa do ok dele: a proposta inicial descartava gatilhos pela dificuldade de identificar o autor, que se resolve no ponto único em que a conexão é entregue.

## Desenho

### Tabela `audit_log`

`id`, `occurred_at`, `kind` (`CHANGE` ou `ACCESS`), `action`, `actor_type` (`USER`, `CUSTOMER`, `SYSTEM`, `ANONYMOUS`), `actor_id`, `actor_name` e `actor_role` (copiados no momento, sobrevivem à exclusão da conta), `ip`, `request_id`, `entity` (tabela), `entity_id`, `before` e `after` (JSONB; em alteração, só os campos que mudaram).

Um gatilho recusa `UPDATE` e `DELETE` na tabela, exceto pela limpeza de retenção. Limite conhecido: quem tem o usuário master do banco pode desligar o gatilho.

### Autor e contexto

Um contexto por requisição (`AsyncLocalStorage`), lido antes de pedir a conexão ao pool (depois o callback pode rodar no contexto de outra requisição), guarda autor, IP, `request_id` (UUID, devolvido em `x-request-id`) e a ação (método e rota). Ao entregar uma conexão, o driver grava esses valores na sessão do Postgres; sem contexto (job, script, migração) o autor é `SYSTEM` com o nome do job ou script. Conexão reaproveitada nunca herda o autor anterior.

O IP é o já resolvido pelo `ClientIpService`, o mesmo do limite de tentativas. Com isso o tráfego do painel deixa de aparecer como o IP do contêiner, também nos logs.

### Mudanças (`CHANGE`)

Gatilho de linha em toda tabela de negócio. Os repositórios que hoje apagam e reinserem todos os filhos (estoque, venda, modelo, carteira) passam a gravar só a diferença, senão uma venda geraria centenas de linhas sem mudança real. Uma lista explícita guarda as tabelas fora do histórico (a própria `audit_log`, `migrations`, favoritos, caches e contadores derivados) e um teste falha se existir tabela que não está nem auditada nem na lista.

Campos:
- Nunca gravados: hash de senha, `token_version`, tokens, código do link de catálogo, CPF cifrado ou em hash.
- Dados pessoais de cliente (nome, telefone, e-mail, endereço, CEP, coordenadas): registra que mudou, sem o valor. `cpf_mask` e `cognito_sub` não são gravados. Quando o autor é cliente, só o `actor_id`; o nome é resolvido na leitura. Assim a exclusão pela LGPD não precisa reescrever o histórico.
- Dados da equipe (nome, e-mail, telefone, papel, status): antes e depois, para flagrar tomada de conta.

### Acessos (`ACCESS`)

Gravados pela aplicação nos pontos de autenticação, no filtro de erros (403 e 429) e na limitação de tentativas. E-mail de tentativa com conta inexistente não é gravado, só o IP. Repetições de 429 e 403 do mesmo IP e rota são contadas em memória e gravadas uma vez por minuto, para um ataque não encher o banco.

Falha ao gravar um acesso não derruba o login: vai para o log de erro. Falha ao gravar uma mudança derruba a mudança (é a mesma transação).

### Retenção

12 meses, apagados por uma rotina diária. `docs/LGPD.md` passa a descrever o que é guardado e por quê.

### Tela

Nova aba "Histórico" em Configurações, só para ADMIN (e a rota da API exige ADMIN). `DataTable` paginada no servidor, uma linha por requisição (ou por execução de job), com o nome vindo da rota e das diferenças: data, quem, ação em português ("Alterou preço da peça 0424A"), IP. Filtros por período, pessoa, tipo de registro, mudança ou acesso. Ao abrir uma linha, a comparação antes e depois de cada registro tocado. Textos em pt e en.

## Fica a cargo de quem implementa

Nomes exatos das ações e rótulos, índices, formato da agregação e a ordem dos passos.

Os gatilhos só existem no Postgres: os testes desta parte rodam em Postgres real, não no SQLite padrão.

## Usuário de banco da aplicação (incluído, decisão do usuário)

A aplicação deixa de conectar com o usuário master do RDS. Ela usa um usuário sem privilégio de dono (lê e grava dados; na `audit_log` só insere e lê). Migrações e a limpeza de retenção usam o master. Muda Terraform, deploy e segredos, sem custo mensal.
