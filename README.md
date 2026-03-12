# Edge Gallery — Cloudflare Example

This repository demonstrates a small full-stack app using Cloudflare's edge platform:
- `edge-gallery` — a Cloudflare Worker backend (D1, R2, KV, Durable Objects)
- `gallery-web` — a Next.js frontend (OpenNext / Next.js App Router)

This README covers: quick installation, useful dev commands, and a short
pros/cons guide for using Cloudflare for frontend, backend, and related services.

**Installation**

- Prerequisites:
  - **Node.js** (LTS) and `npm` installed.
  - **wrangler** (bundled via `npx wrangler` — no global install required).
  - On Windows, for previewing Next.js on the Workers runtime use WSL2 or Docker.

- Quick start (dev):

  1. Clone the repo and install deps for the frontend:

     ```bash
     cd gallery-web
     npm install
     ```

  2. Start the Worker dev server (runs on port 8787):

     ```bash
     cd edge-gallery
     npx wrangler dev --port 8787
     ```

  3. Prepare the frontend env and run Next dev (port 3000):

     ```bash
     cd gallery-web
     cp .env.local.example .env.local
     # edit .env.local to match your Worker URL and API key
     npm run dev
     ```

  4. Apply the D1 schema locally (creates `images` table):

     ```bash
     cd edge-gallery
     npx wrangler d1 execute gallary-db --file=./schema.sql --local
     ```

  5. Upload a Worker secret (API key) for development:

     ```bash
     cd edge-gallery
     npx wrangler secret put API_SECRET
     # paste the same value into gallery-web/.env.local as WORKER_API_KEY
     ```

**Dev commands (quick reference)**

- Worker dev: `cd edge-gallery && npx wrangler dev`
- Apply D1 schema locally: `npx wrangler d1 execute gallary-db --file=./schema.sql --local`
- List Worker secrets: `npx wrangler secret list`
- Next dev: `cd gallery-web && npm run dev`
- Type-check frontend: `cd gallery-web && npx tsc --noEmit`

**Design trade-offs: Cloudflare platform — pros & cons**

Below are short, practical notes to choose which parts of your app to run on Cloudflare.

**Frontend (Next.js on Cloudflare / OpenNext / Pages)**
- **Pros:**
  - **Edge-first rendering:** ultra-low latency for first byte when serving from PoPs.
  - **Integrated CDN:** automatic caching at the edge with strong Cache-Control/ETag support.
  - **Single deploy target:** static and SSR pages can be served from the same platform.
  - **Miniflare / OpenNext:** useful dev experience for Cloudflare runtime testing.
- **Cons / Considerations:**
  - **Runtime differences:** Next.js features that rely on Node-specific APIs may need compatibility flags.
  - **Preview/preview-mode on Windows:** `wrangler dev --minify` or `workerd` may require WSL2 or Docker.
  - **Build complexity:** adapter tooling (OpenNext) introduces an extra build step and constraints.

**Backend (Workers, D1, R2, KV, Durable Objects)**
- **Pros:**
  - **Global distribution:** run logic at the edge with minimal latency to users.
  - **Low egress cost:** R2 has no egress fees to Workers and often cheaper than origin-hosting.
  - **Managed primitives:** D1 (SQL), R2 (object store), KV, and DOs cover most backend needs without managing infra.
  - **Fine-grained performance:** small, single-purpose Workers keep CPU and memory usage predictable.
- **Cons / Considerations:**
  - **Platform limits:** Worker isolates have CPU/memory constraints (128 MB heap, CPU quotas on Free tiers).
  - **State model:** no in-process global memory; use D1/KV/DOs for persistence and coordination.
  - **Consistency trade-offs:** KV is eventually consistent; use Durable Objects for strong consistency.
  - **Cold-start characteristics:** generally tiny but design must avoid long synchronous startup.

**Other platform points**
- **Durable Objects:** excellent for globally-consistent counters or coordination, but add a routing/latency hop for cross-region writes.
- **KV:** ideal for small config and caching, but remember 60s min TTL and eventual consistency.
- **Testing:** `@cloudflare/vitest-pool-workers` and Miniflare provide realistic local tests.

**Security and operational tips**
- **Never commit secrets:** use Wrangler secrets (`npx wrangler secret put`) or CI secret storage.
- **Timing-safe comparisons:** use HMAC/timing-safe checks for API keys to avoid timing attacks.
- **CORS:** use an explicit allowlist and `Vary: Origin` to avoid accidental open APIs.
- **Rate limiting:** hash IPs before storing to respect privacy and GDPR.

**Should you use Cloudflare? Quick guidance**
- Use Cloudflare if you want global low-latency delivery, integrated CDN, and managed edge primitives (R2, D1, KV, DO).
- Consider alternatives if your workload needs heavy CPU, long-running processes, or large in-memory workloads per request.

**Where to go next in this repo**
- Worker code: [edge-gallery/src](edge-gallery/src)
- Frontend: [gallery-web](gallery-web)
- Best practices and explanations: [BEST_PRACTICES.md](BEST_PRACTICES.md)

If you want, I can also:
- Add a presigned-URL endpoint and client flow (30s/60s expiry) as an example.
- Add a short troubleshooting section for common dev issues on Windows (workerd / WSL notes).

*** End Patch