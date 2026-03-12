// open-next.config.ts
// ─────────────────────────────────────────────────────────────────────────────
// This file tells @opennextjs/cloudflare HOW to build your Next.js app for
// the Workers runtime. The default config is enough for most projects.
//
// For ISR / incremental cache, enable the R2 incremental cache override
// (requires an R2 bucket named "NEXT_INC_CACHE_R2_BUCKET" in wrangler.jsonc):
//
//   import r2Cache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
//   export default defineCloudflareConfig({ incrementalCache: r2Cache });

import { defineCloudflareConfig } from '@opennextjs/cloudflare';

export default defineCloudflareConfig();
