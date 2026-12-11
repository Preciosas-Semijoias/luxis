import { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  agentRules: false,
  skipProxyUrlNormalize: false,
  skipTrailingSlashRedirect: true,
  reactStrictMode: true,
  // Acesso pelo celular na mesma rede em dev (ex.: PRECIOSAS_DEV_HOST=192.168.0.10)
  allowedDevOrigins: process.env.PRECIOSAS_DEV_HOST
    ? [process.env.PRECIOSAS_DEV_HOST]
    : undefined,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com'
      },
      // Cloudinary simulado (dev/mock-services)
      ...(process.env.NODE_ENV !== 'production'
        ? [{ protocol: 'http' as const, hostname: 'localhost', port: '4010' }]
        : [])
    ]
  }
}

const withNextIntl = createNextIntlPlugin('./src/lib/i18n/request.ts')

export default withNextIntl(nextConfig)
