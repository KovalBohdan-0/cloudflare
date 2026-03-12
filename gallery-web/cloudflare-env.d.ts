/**
 * cloudflare-env.d.ts — Cloudflare binding type augmentations
 *
 * HOW TO GENERATE:
 *   npm run cf-typegen
 *   (= wrangler types --env-interface CloudflareEnv)
 *
 * This stub makes TypeScript happy until you run the generator.
 * The real interface is auto-generated from wrangler.jsonc bindings.
 *
 * These types are added to the global `Env` understood by OpenNext via
 *   getCloudflareContext<CloudflareEnv>().env
 */
interface CloudflareEnv {
  // Service binding to the edge-gallery Worker
  WORKER_SELF_REFERENCE: Fetcher;

  // Secrets (set via `wrangler secret put`)
  NEXTJS_ENV: string;
}
