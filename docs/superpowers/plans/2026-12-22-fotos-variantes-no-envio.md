# Fotos com tamanhos prontos no envio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O servidor deixa de redimensionar imagens: cada envio grava três tamanhos e o site os busca direto no CloudFront.

**Architecture:** O backend assina três POSTs por foto (original, `-medium.jpg`, `-thumb.jpg`). O painel gera os três JPEG no navegador. O site troca o otimizador do Next por um *loader* que escolhe o objeto pelo tamanho pedido.

**Tech Stack:** NestJS, `@aws-sdk/s3-presigned-post`, Next 16 (`images.loader: 'custom'`), Canvas 2D, Jest (backend), Vitest (painel e site), Orval.

**Spec:** `docs/superpowers/specs/2026-12-22-aws-instancia-unica-fotos-design.md` (seção "Fotos")

## Global Constraints

- Lado maior: original **1600 px** (`product-models`) e **2400 px** (`campaigns`); média **960 px**; miniatura **480 px**. Nunca ampliar.
- Variantes em **JPEG**: `<uuid>-medium.jpg` e `<uuid>-thumb.jpg`.
- Objetos sobem com `Cache-Control: public, max-age=31536000, immutable`.
- A redução vale em **todos** os envios, dentro de `use-media-upload.ts`.
- Variante que falha derruba o envio, com mensagem.
- Não há foto em produção: sem script de conversão.
- Node ≥ 26.8.2. `npm run check`, `npm run typecheck`, `npm run api:check` limpos. Textos novos em `pt` e `en`.
- Decisão deste plano: o painel envia **também o original em JPEG** (o Safari não gera WebP). O backend segue aceitando JPEG, PNG e WebP.

## Review Focus

- PNG com transparência: o fundo vira **branco**, não preto (tarefa 2).
- Foto de iPhone em pé com rotação no EXIF: sai em pé (tarefa 2).
- Imagem menor que o tamanho alvo: não é ampliada (tarefa 2).
- URL que não é da mídia do sistema (arquivo de `public/`, seed com `picsum`): passa intacta pelo site (tarefa 3).
- Falha no segundo ou terceiro envio: o formulário não recebe URL nenhuma (tarefa 2).

---

### Task 1: Backend assina três objetos

**Files:**
- Modify: `backend/src/shared/infra/media/media.service.ts`
- Modify: `backend/src/modules/product-model/application/dtos/catalog-publishing.dto.ts`
- Modify: `backend/src/modules/campaign/presentation/campaign.controller.ts` (texto do `@ApiOperation`)
- Regenerate: `backend/openapi.json`, `frontend/src/api/**`, `frontend/src/types/openapi.d.ts`
- Test: `backend/test/unit/media/media.service.spec.ts`

**Interfaces:**
- Produces:
  - `interface MediaVariantPolicy { url: string; fields: Record<string,string>; key: string; publicUrl: string }` (substitui `MediaThumbPolicy`)
  - `MediaUploadPolicy { url; fields; key; publicUrl; expiresAt; medium: MediaVariantPolicy; thumb: MediaVariantPolicy }`
  - Constantes `MEDIA_THUMB_MAX_BYTES = 512 * 1024`, `MEDIA_MEDIUM_MAX_BYTES = 1536 * 1024`, `MEDIA_VARIANT_CONTENT_TYPE = 'image/jpeg'`, `MEDIA_CACHE_CONTROL`
  - `thumbUrlFor(publicUrl)` passa a devolver `-thumb.jpg`
  - DTO `ImageThumbUploadDto` renomeado para `ImageVariantUploadDto`, usado por `thumb` e `medium`

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('assina original, média e miniatura com o mesmo uuid e cache imutável', async () => {
  const p = await service.createUploadPolicy('image/jpeg')
  const id = p.key.replace('product-models/', '').replace('.jpg', '')
  expect(p.medium.key).toBe(`product-models/${id}-medium.jpg`)
  expect(p.thumb.key).toBe(`product-models/${id}-thumb.jpg`)
  for (const part of [p, p.medium, p.thumb]) {
    expect(part.fields['Cache-Control']).toBe('public, max-age=31536000, immutable')
  }
  expect(p.medium.fields['Content-Type']).toBe('image/jpeg')
})

it('deleteByPublicUrl apaga os três objetos', async () => {
  // url .../campaigns/<id>.jpg -> DeleteObject para <id>.jpg, <id>-medium.jpg e <id>-thumb.jpg
})

it('assertOwnUrl recusa a variante como se fosse original', () => {
  // .../product-models/<id>-medium.jpg e -thumb.jpg lançam BadRequestException
})
```

- [ ] **Step 2:** `npm --prefix backend test -- media.service` → FAIL (`medium` indefinido).
- [ ] **Step 3:** Implementar. `thumbKeyFor` vira `variantKeysFor(key: string): string[]`. Uma função privada monta o POST de cada variante (limite de bytes por parâmetro); `Cache-Control` entra em `Fields` dos três.
- [ ] **Step 4:** O mesmo comando → PASS.
- [ ] **Step 5:** Atualizar o DTO, rodar `npm run api:generate` e conferir que o diff gerado só traz `medium` e o novo nome do tipo.
- [ ] **Step 6:** Commit `feat(midia): política de envio com três tamanhos`.

### Task 2: Painel gera os três JPEG

**Files:**
- Create: `frontend/src/lib/resize-image.ts`, `frontend/src/lib/resize-image.test.ts`
- Modify: `frontend/src/hooks/use-media-upload.ts`, `frontend/src/lib/photo.ts` (`thumbUrl` → `.jpg`)
- Modify: `frontend/src/components/models/model-dialog.tsx`, `catalog-dialog.tsx` (remover `compressImage`), `components/ui/thumb.tsx` (comentário)
- Modify: `frontend/package.json` (remover `browser-image-compression`)
- Test: `frontend/src/hooks/use-media-upload.test.tsx`

**Interfaces:**
- Consumes: `MediaUploadPolicy.medium` e `.thumb` (tarefa 1).
- Produces: `resizeToJpeg(file: Blob, maxSide: number, quality: number): Promise<File>`; constantes `ORIGINAL_MAX_SIDE = { 'product-model': 1600, campaign: 2400 }`, `MEDIUM_MAX_SIDE = 960`, `THUMB_MAX_SIDE = 480`. A assinatura de `useMediaUpload(target)` não muda.

- [ ] **Step 1: Testes de `resizeToJpeg`** (mockar `createImageBitmap` e o contexto do canvas)

```ts
it('pinta o fundo de branco antes de desenhar', ...)   // fillStyle '#fff'; fillRect chamado antes de drawImage
it('respeita a rotação do EXIF', ...)                  // createImageBitmap(file, { imageOrientation: 'from-image' })
it('reduz pelo lado maior mantendo a proporção', ...)  // 3000x4000, max 1600 -> canvas 1200x1600
it('não amplia imagem menor', ...)                     // 300x400, max 480 -> canvas 300x400
it('devolve image/jpeg', ...)                          // file.type === 'image/jpeg'
```

- [ ] **Step 2:** `npm --prefix frontend test -- resize-image` → FAIL.
- [ ] **Step 3:** Implementar `resizeToJpeg` com `createImageBitmap`, `<canvas>` e `toBlob('image/jpeg', quality)`; `toBlob` nulo rejeita. Fechar o bitmap.
- [ ] **Step 4:** O mesmo comando → PASS.
- [ ] **Step 5: Testes do hook** (mockar `resizeToJpeg`; substituem o teste da miniatura webp)

```ts
it('pede a política como image/jpeg e envia original, média e miniatura', ...)
// createUrl({ contentType: 'image/jpeg' }); 3 POSTs; resizeToJpeg chamado com 1600, 960, 480
it('campanha reduz o original para 2400', ...)
it('falha na média não devolve URL', ...)      // 2º POST {ok:false} -> rejects t('uploadError')
it('falha na miniatura não devolve URL', ...)  // 3º POST {ok:false} -> rejects
it('recusa tipo fora da lista e arquivo acima de 10 MB sem tocar na rede', ...) // mantido
```

- [ ] **Step 6:** `npm --prefix frontend test -- use-media-upload` → FAIL.
- [ ] **Step 7:** Reescrever `uploadOne`: valida o arquivo de entrada, gera os três (qualidade 0,82 / 0,8 / 0,72), pede a política e envia os três; qualquer falha lança. Apagar `sendThumb`. Nos dois diálogos, chamar `upload` direto.
- [ ] **Step 8:** `npm --prefix frontend test` e `npm run typecheck` → PASS.
- [ ] **Step 9:** Commit `feat(admin): gera os três tamanhos da foto em todos os envios`.

### Task 3: Site busca o tamanho pronto

**Files:**
- Create: `site/src/lib/image-loader.ts`, `site/src/lib/image-loader.test.ts`
- Modify: `site/next.config.ts`, `site/Dockerfile`, `site/.env.example`, `docker-compose.yml` (serviço `site`)
- Modify: `.github/workflows/deploy-frontends.yml` (tirar o build-arg `MEDIA_PUBLIC_BASE_URL`)

**Interfaces:**
- Consumes: convenção de nomes das tarefas 1 e 2.
- Produces: `export default function imageLoader({ src, width }: { src: string; width: number; quality?: number }): string`

- [ ] **Step 1: Testes**

```ts
const base = 'https://d111.cloudfront.net/product-models/0a1b2c3d-0000-4000-8000-000000000001'
it.each([
  [256, `${base}-thumb.jpg`], [480, `${base}-thumb.jpg`],
  [481, `${base}-medium.jpg`], [960, `${base}-medium.jpg`],
  [961, `${base}.png`], [2400, `${base}.png`]
])('largura %i', (width, esperado) => {
  expect(imageLoader({ src: `${base}.png`, width })).toBe(esperado)
})
it('vale para campaigns/', ...)
it.each(['/brand/avatar.webp', 'https://picsum.photos/600/800', `${base}-thumb.jpg`, `${base}.png?x=1`])(
  'não mexe em %s', (src) => expect(imageLoader({ src, width: 320 })).toBe(src))
```

- [ ] **Step 2:** `npm --prefix site test -- image-loader` → FAIL.
- [ ] **Step 3:** Implementar o loader (casa só `/(product-models|campaigns)/<uuid>.(jpg|png|webp)` no fim da URL; sem variável de ambiente). Em `next.config.ts`:

```ts
images: {
  loader: 'custom',
  loaderFile: './src/lib/image-loader.ts',
  deviceSizes: [480, 960, 1600, 2400],
  imageSizes: [96, 256, 384]
}
```

Remover `remotePatterns`, `unoptimized`, `IMAGE_EXTRA_HOSTS`, `IMAGES_UNOPTIMIZED` e o build-arg `MEDIA_PUBLIC_BASE_URL` de onde aparecerem. `MEDIA_PUBLIC_BASE_URL` em execução só permanece se outro código do site a ler (conferir com `grep`).

- [ ] **Step 4:** `npm --prefix site test` e `npm run typecheck` → PASS.
- [ ] **Step 5: Verificar no dev.** `npm run dev:up`; enviar uma foto pelo painel; abrir o produto e a home com campanha no site. Nenhuma requisição a `/_next/image` (aba de rede); as fotos pedem `-thumb.jpg` e `-medium.jpg`. Fotos enviadas antes desta mudança no dev não têm variantes: reenviar.
- [ ] **Step 6:** `npm run check` e `npm run dev:mocks-test` → PASS. Commit `feat(site): fotos direto da mídia, sem o otimizador do Next`.
