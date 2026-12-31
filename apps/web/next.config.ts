import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

/** The browser only ever talks to this origin, which keeps the session cookies first-party. */
const API_URL = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

const config: NextConfig = {
  output: process.env.BUILD_STANDALONE === 'true' ? 'standalone' : undefined,
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  poweredByHeader: false,
  rewrites: () => Promise.resolve([{ source: '/api/v1/:path*', destination: `${API_URL}/api/v1/:path*` }]),
  headers: () => Promise.resolve([{
    source: '/:path*',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      // Reset and verification links carry tokens in the URL, so nothing is sent as a referrer.
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ],
  }]),
};
export default createNextIntlPlugin('./src/i18n/request.ts')(config);
