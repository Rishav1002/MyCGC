import type { NextConfig } from 'next';
import { getSecurityHeaders } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  devIndicators: false,
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'handlers.cgc.ac.in',
      },
    ],
  },
  async headers() {
    const headerMap = getSecurityHeaders();
    return [
      {
        source: '/:path*',
        headers: Object.entries(headerMap).map(([key, value]) => ({
          key,
          value,
        })),
      },
    ];
  },
};

export default nextConfig;
