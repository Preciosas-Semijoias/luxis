# Placeholders do site (portão H6)

Tudo que ainda é provisório no `site/`. Os textos ficam em `src/content/placeholders.ts`
(chave = `grupo.campo`); troque lá e atualize este arquivo. Um teste
(`src/app/pages.test.tsx`) falha se uma chave nova do arquivo não estiver listada aqui.

Legenda: **rascunho** = texto curto escrito no tom de `brand.ts` (voice), a revisar;
**lorem** = preenchimento sem sentido, a trocar por conteúdo real.

| Arquivo | Chave | Tipo | O que falta |
|---|---|---|---|
| `src/content/placeholders.ts` | `home.heroTitle` | rascunho | Título final do herói da Home. |
| `src/content/placeholders.ts` | `home.heroText` | rascunho | Texto de apoio do herói, aprovado pelas donas. |
| `src/content/placeholders.ts` | `home.aboutSummary` | rascunho | Resumo real da marca. |
| `src/content/placeholders.ts` | `home.testimonials` | lorem | Depoimentos reais (texto, nome e, se quiserem, cidade) com autorização das clientes. |
| `src/content/placeholders.ts` | `home.resellerPitch` | rascunho | Chamada final para revendedoras. |
| `src/content/placeholders.ts` | `about.lead` | rascunho | Frase de abertura da página Sobre. |
| `src/content/placeholders.ts` | `about.story` | lorem | História real da marca (origem, quem somos). |
| `src/content/placeholders.ts` | `about.values` | rascunho | Valores reais da marca. |
| `src/content/placeholders.ts` | `contact.lead` | rascunho | Texto de abertura de Contato. |
| `src/content/placeholders.ts` | `contact.hours` | lorem | Horário e prazo de resposta do atendimento. |
| `src/content/placeholders.ts` | `reseller.lead` | rascunho | Texto de abertura de Seja revendedora. |
| `src/content/placeholders.ts` | `reseller.benefits` | lorem | Condições reais para revendedoras (comissão, pedido mínimo, suporte). |
| `src/content/placeholders.ts` | `reseller.steps` | rascunho | Passos reais do cadastro e da aprovação. |
| `src/content/placeholders.ts` | `privacy.sections` | rascunho jurídico | **Política de privacidade completa, RASCUNHO (H4)**, em `src/content/legal/privacy.ts`. Pendente de revisão por profissional habilitado; não é aconselhamento jurídico. Contém os marcadores `[A PREENCHER: ...]` da tabela abaixo. Antes de publicar: confirmar que a área da cliente (2.9) oferece ver/corrigir, exportar, desmarcar novidades e excluir, e que os leads (2.8) seguem o descrito (24 meses; nome e telefone para a revendedora). Enquanto isso, a página mostra a faixa "Rascunho" e sai dos buscadores (`noindex`). |
| `src/content/placeholders.ts` | `terms.sections` | rascunho jurídico | **Termos de uso completos, RASCUNHO (H4)**, em `src/content/legal/terms.ts`. Mesma sinalização e mesmos marcadores. |
| `src/content/placeholders.ts` | `images.hero` | alt provisório | `alt` das fotos reais, quando as donas enviarem as imagens. |
| `src/content/placeholders.ts` | `images.about` | alt provisório | Idem (Home e Sobre). |
| `src/content/placeholders.ts` | `images.reseller` | alt provisório | Idem (Seja revendedora). |
| `src/content/placeholders.ts` | `images.contact` | alt provisório | Idem (Contato; a imagem ainda não é usada em nenhuma página). |

## Imagens

Todas as imagens das páginas são gradientes de `public/brand/placeholders/placeholder-01..04.webp`
(mapeadas em `placeholderImages`, no mesmo arquivo). Faltam fotos reais da marca (sem fotos de
posts do Instagram: H6).

## Configuração e dados provisórios

| Item | Situação | O que falta |
|---|---|---|
| WhatsApp `5500000000000` | Valor de partida das configurações do site no backend (`/public/v1/site-settings`). O botão funciona (abre `https://wa.me/5500000000000`), mas não chega a ninguém. | Cadastrar o WhatsApp real da administradora nas configurações do painel. |
| `NEXT_PUBLIC_ADMIN_SIGNUP_URL` | Sem a variável, o CTA "Quero ser revendedora" aponta para `/seja-revendedora` (página informativa, sem botão de cadastro). | URL do cadastro no painel (ex.: `https://app.<domínio>/cadastro`), definida no ambiente de build do site. |
| Links `/catalogo/<slug>` dos destaques | A rota do catálogo é da tarefa 1.8. | Nada aqui; os links passam a funcionar quando a 1.8 entrar. |

## Textos legais: marcadores `[A PREENCHER: ...]` (portão H4)

Definidos em `src/content/legal/pending.ts` (`PENDING`); um teste exige que todo marcador usado nos textos esteja nesta tabela.
Nada foi inventado: razão social, CNPJ, endereço, encarregado, e-mail do canal e foro são da administração; as demais linhas dependem do jurídico.

| Marcador | Quem fornece | Onde aparece |
|---|---|---|
| `[A PREENCHER: razão social do controlador]` | Administração | Política (Quem somos), Termos (O que é este site) |
| `[A PREENCHER: CNPJ]` | Administração | Política, Termos |
| `[A PREENCHER: endereço do controlador]` | Administração | Política |
| `[A PREENCHER: nome do encarregado pelo tratamento de dados]` | Administração | Política (Encarregado) |
| `[A PREENCHER: e-mail do canal do titular]` | Administração | Política (Encarregado) |
| `[A PREENCHER: prazo de resposta aos pedidos do titular]` | Jurídico (H4) | Política (Direitos) |
| `[A PREENCHER: prazo de guarda dos registros de venda, conforme a obrigação legal]` | Jurídico (H4) | Política (Finalidades) |
| `[A PREENCHER: base legal da transferência internacional (art. 33 da LGPD)]` | Jurídico (H4) | Política (Compartilhamento) |
| `[A PREENCHER: idade mínima para criar conta]` | Jurídico (H4) | Política (Crianças), Termos (Conta) |
| `[A PREENCHER: data de início da vigência]` | Administração, após a revisão | Política, Termos |
| `[A PREENCHER: comarca do foro]` | Jurídico (H4) | Termos (Lei e foro) |

Textos de consentimento da criação de conta: `src/content/legal/consent.ts` (`CONSENT_VERSION = '2026-12-rascunho'`), para a tarefa 2.9. Também são rascunho (H4).
