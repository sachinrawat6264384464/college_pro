import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@cms/shared'],
  poweredByHeader: false,
};

export default nextConfig;
