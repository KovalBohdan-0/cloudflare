// next.config.ts
// ─────────────────────────────────────────────────────────────────────────────
// BEST PRACTICE: Call initOpenNextCloudflareForDev() here so the Next.js dev
// server (`next dev`) can access local Cloudflare binding emulations
// (miniflare-backed KV, D1, R2, etc.) via `getCloudflareContext()`.
// This call is a no-op in production builds — it only affects dev mode.

import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  // ── React Compiler (stable in Next.js 16) ──────────────────────────────────
  // Automatically inserts useMemo / useCallback / React.memo where needed.
  // You no longer have to write manual memoisation in most cases.
  reactCompiler: true,

  // ── cacheComponents — enables `use cache` directive (Next.js 16 stable) ────
  // Marks functions and components as cacheable with a simple directive:
  //   async function fetchData() { 'use cache'; cacheTag('tag'); ... }
  // Previously called `experimental.dynamicIO` in Next.js 15.
  cacheComponents: true,

  // Fine-grained image domains for next/image.
  // Add your Cloudflare Worker hostname here.
  images: {
    remotePatterns: [
      { protocol: 'http',  hostname: 'localhost', port: '8787' },
      { protocol: 'https', hostname: '*.workers.dev' },
    ],
  },
};

export default nextConfig;
