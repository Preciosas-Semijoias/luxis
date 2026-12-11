/**
 * "Agora" em UTC como `timestamp` (sem fuso), na mesma base das colunas
 * `sent_at`, `returned_at` e `closed_at` do módulo de qualidade. `now()` puro é
 * `timestamptz`: ao gravar numa coluna `timestamp` ele vira a hora local da
 * SESSÃO e, ao comparar, o `timestamp` é reinterpretado no fuso da sessão de
 * quem lê — conexões com TimeZone diferente davam dias negativos e atrasos
 * errados. Gravar e comparar sempre em UTC deixa o resultado independente do
 * TimeZone da sessão.
 *
 * Linhas antigas (gravadas com `now()` puro antes desta correção): NÃO há
 * migração de dados, de propósito. As tabelas nasceram na branch
 * `feat/institucional-catalogo-aws`, que ainda não foi para `main` nem para
 * produção; só existem em bancos de dev, cuja sessão é UTC (o Postgres do
 * docker-compose tem `TimeZone = UTC` e o repositório não configura outro
 * fuso), então os valores já estão em UTC. Não há base para saber o fuso
 * original de uma linha, e corrigir às cegas a estragaria.
 */
export const UTC_NOW = `timezone('UTC', now())`
