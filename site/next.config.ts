import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

// Em produção, nada de script, quadro ou formulário de outra origem. O
// 'unsafe-inline' fica porque o Next injeta scripts inline sem nonce.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http://localhost:*",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: http://localhost:*",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ')

const cspHeaders =
  process.env.NODE_ENV === 'production'
    ? [{ key: 'Content-Security-Policy', value: CSP }]
    : []

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: { agentUpgrade: false },
  // Não gerar AGENTS.md (o next dev recriava o arquivo a cada subida)
  agentRules: false,
  poweredByHeader: false,
  // Sem o otimizador do Next: o loader aponta direto para o tamanho pronto na mídia
  images: {
    loader: 'custom',
    loaderFile: './src/lib/image-loader.ts',
    deviceSizes: [360, 480, 720, 960, 1600, 2400],
    imageSizes: [96, 256]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          ...cspHeaders,
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()'
          }
        ]
      }
    ]
  }
}

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

export default withNextIntl(nextConfig)
