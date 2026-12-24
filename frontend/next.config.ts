import { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

// Em produção, nada de script, quadro ou formulário de outra origem. O
// 'unsafe-inline' fica porque o Next injeta scripts inline sem nonce.
const CSP = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' e o quadro blob: são do gerador de PDF (recibo e romaneio).
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "frame-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http://localhost:*",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob: https: http://localhost:*",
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
  agentRules: false,
  skipProxyUrlNormalize: false,
  skipTrailingSlashRedirect: true,
  reactStrictMode: true,
  experimental: { agentUpgrade: false },
  // Acesso pelo celular na mesma rede em dev (ex.: PRECIOSAS_DEV_HOST=192.168.0.10)
  allowedDevOrigins: process.env.PRECIOSAS_DEV_HOST
    ? [process.env.PRECIOSAS_DEV_HOST]
    : undefined,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          ...cspHeaders
        ]
      }
    ]
  },
  // Favoritos antigos: leads viraram pedidos.
  async redirects() {
    return ['home', 'my-space'].flatMap((area) => [
      {
        source: `/:locale(pt|en)/${area}/leads`,
        destination: `/:locale/${area}/orders`,
        permanent: true
      },
      {
        source: `/${area}/leads`,
        destination: `/${area}/orders`,
        permanent: true
      }
    ])
  }
}

const withNextIntl = createNextIntlPlugin('./src/lib/i18n/request.ts')

export default withNextIntl(nextConfig)
