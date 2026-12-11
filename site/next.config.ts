import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

// Hosts extras de imagem so para ambiente local (ex.: o seed usa placehold.co).
// Em producao fica vazio: so o CloudFront da midia (MEDIA_PUBLIC_BASE_URL) entra.
// Em dev, picsum.photos (fotos do seed do backend) e placehold.co entram por padrao: sem isso
// o catalogo quebra com "hostname not configured" ate alguem criar o .env.local.
const extraImageHosts = (
  process.env.IMAGE_EXTRA_HOSTS ??
  (process.env.NODE_ENV !== 'production' ? 'picsum.photos,placehold.co' : '')
)
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

// CloudFront da midia: o host vem de MEDIA_PUBLIC_BASE_URL (nunca fixo no codigo).
const mediaPattern = (() => {
  try {
    const url = new URL(process.env.MEDIA_PUBLIC_BASE_URL ?? '')
    return [
      {
        protocol: url.protocol.replace(':', '') as 'http' | 'https',
        hostname: url.hostname,
        ...(url.port && { port: url.port })
      }
    ]
  } catch {
    return []
  }
})()

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: { agentUpgrade: false },
  // Não gerar AGENTS.md (o next dev recriava o arquivo a cada subida)
  agentRules: false,
  poweredByHeader: false,
  images: {
    // Dev em Docker: o otimizador do Next roda no container e não alcança o
    // `localhost:4010` do navegador (mídia simulada); o compose liga isto no site.
    unoptimized: process.env.IMAGES_UNOPTIMIZED === 'true',
    remotePatterns: [
      ...mediaPattern,
      ...extraImageHosts.map((hostname) => ({
        protocol: 'https' as const,
        hostname
      })),
      // Midia simulada (dev/mock-services)
      ...(process.env.NODE_ENV !== 'production'
        ? [{ protocol: 'http' as const, hostname: 'localhost', port: '4010' }]
        : [])
    ]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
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
