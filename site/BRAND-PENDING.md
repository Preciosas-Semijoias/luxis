# Pendencias de marca (precisam das donas / do Gabriel)

O HTML publico do Instagram so entrega nome, contagens e o avatar 150x150. Falta:

1. **Fotos de posts** (ate 40). Exportar do Instagram (ou do celular) as melhores fotos de produto.
2. **Logo em alta resolucao** (PNG/SVG com fundo transparente), para substituir `public/brand/avatar.webp`.
3. **Bio oficial** e, se houver, tom de voz/legendas preferidos (hoje sao propostas em `src/config/brand.ts`).
4. Confirmar paleta e tipografia propostas.

## Como colocar as fotos

1. Copie as imagens para uma pasta local (qualquer nome; jpg, png, webp, heic ou avif).
2. Na raiz do repositorio:

   ```bash
   node site/scripts/collect-instagram.mjs --from-dir <pasta>
   ```

   O script converte para WebP (lado maior <= 1600 px, <= 300 KB), grava `site/public/brand/posts/post-01.webp...`
   e atualiza `site/public/brand/manifest.json`. Funciona offline.
3. Enquanto isso, o site usa `public/brand/placeholders/placeholder-01..06.webp` (gradientes neutros na paleta).
   Para regenerar so os placeholders: `node site/scripts/collect-instagram.mjs --placeholders`.
