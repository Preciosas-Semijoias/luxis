# Marca: origem dos arquivos e do que e proposta

Uso das fotos e da identidade **autorizado pelas donas da marca** (Preciosas Semijoias).
Coleta em 2026-12-04 por `site/scripts/collect-instagram.mjs`, apenas com o HTML publico de
<https://www.instagram.com/preciosastt_semijoias/> (sem login, sem API privada; 2 requisicoes).
Nenhum dado de terceiros (comentarios, seguidores) foi salvo.

## Arquivos

| Arquivo | Origem | Data |
| --- | --- | --- |
| `public/brand/avatar.webp` (150x150, 1,5 KB) | `og:image` do perfil (avatar publico 150x150, o maior que a pagina entrega sem login). Serve de logo provisorio | 2026-12-04 |
| `public/brand/placeholders/placeholder-01..06.webp` | Gerados localmente (gradientes na paleta, sem texto) | 2026-12-04 |
| `public/brand/manifest.json` | Gerado pelo script: arquivo, origem, data, dimensoes, bytes | 2026-12-04 |

Fotos de posts: **nao obtidas** (o HTML publico nao as traz). Ver `BRAND-PENDING.md`.

## Dados do perfil (og:title / og:description, 2026-12-04)

Nome: "Preciosas semijoias acessorios pulseiras colares aneis brincos"; 1.962 seguidores, 233 posts.
Bio: nao publica sem login.

## O que e proposta (confirmar com as donas)

- **Paleta** (`src/config/brand.ts`): derivada da cor do logo (turquesa) + marfim, champagne e dourado. Contrastes AA documentados no proprio arquivo.
- **Tipografia**: Cormorant Garamond (titulos) + Inter (texto) via `next/font/google`.
- **Tom de voz** e **bio**: propostas neutras-elegantes, sem base em legendas publicas.
- **Logo**: o avatar 150x150 e provisorio; precisa do arquivo em alta.
