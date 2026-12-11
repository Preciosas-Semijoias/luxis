import { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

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
