# Cloudflare Edge Best Practices

This file documents every important concept demonstrated in the `edge-gallery` Worker
and `gallery-web` Next.js 16 project. Read this alongside the code — every comment in
the source refers back to the concepts here.

![image.png](image.png)

---

## Table of Contents

1. [Cloudflare Workers Runtime Model](#1-cloudflare-workers-runtime-model)
2. [Bindings — Which Storage to Use When](#2-bindings--which-storage-to-use-when)
3. [Routing — URLPattern vs if/else chains](#3-routing--urlpattern-vs-ifelse-chains)
4. [Middleware Pattern](#4-middleware-pattern)
5. [Security — CORS, Auth, Rate Limiting](#5-security--cors-auth-rate-limiting)
6. [Durable Objects — Global Consistency](#6-durable-objects--global-consistency)
7. [ctx.waitUntil — Non-blocking Work](#7-ctxwaituntil--non-blocking-work)
8. [Streaming vs Buffering](#8-streaming-vs-buffering)
9. [Testing with vitest-pool-workers](#9-testing-with-vitest-pool-workers)
10. [OpenNext Cloudflare Adapter](#10-opennext-cloudflare-adapter)

---

## 1. Cloudflare Workers Runtime Model

### Isolates, not containers
Workers run in **V8 Isolates** — the same engine inside Chrome but without Node.js
APIs. Each request gets a fresh isolate. There is **no shared memory between requests**.

```
Request A  → Isolate A  (memory allocated)  → Response A  (memory freed)
Request B  → Isolate B  (fresh memory)       → Response B
```

### What this means for you
- **No in-process caching** with a plain `let cache = new Map()` — that map is gone after
  the request ends. Use KV, D1, or Durable Objects instead.
- **Cold starts are fast (~0 ms)** because isolates start in microseconds (no OS process).
- **CPU limit**: 10 ms CPU time per request on the Free plan, 30 s on Paid (Unbound).
  CPU time = time your JS actually runs; waiting for I/O doesn't count.
- **Memory limit**: 128 MB per isolate. Never buffer a large R2 object into memory.

### Compatibility flags
Some newer platform APIs (Node.js built-ins, `fetch` /restrictions) require opt-in:

```toml
# wrangler.toml
compatibility_flags = ["nodejs_compat"]              # enables Node.js crypto, Buffer, stream, etc.
compatibility_flags = ["global_fetch_strictly_public"] # Next.js: prevents internal fetch loops
```

---

## 2. Bindings — Which Storage to Use When

| Binding | Type | Use Case | Latency | Notes |
|---------|------|----------|---------|-------|
| **KV** | Key-Value store | Edge caching, config, session data | ~1 ms read | Eventually consistent; min TTL = 60 s |
| **D1** | SQLite database | Relational data, queries, joins | ~2–10 ms | Single-region primary; read replicas via beta flag |
| **R2** | Object store | Binary blobs: images, files, backups | ~5–50 ms | S3-compatible; no egress fees |
| **Durable Objects** | Stateful actor | Global counters, locks, real-time state | ~100 ms (1 round-trip) | Single-threaded; globally consistent |
| **Queues** | Message queue | Background jobs, retries, fan-out | async | At-least-once delivery |
| **Service bindings** | Worker-to-Worker RPC | Micro-service calls within Cloudflare | ~1 ms | No egress; stays on CF network |

### KV Gotchas
```typescript
// ❌ TTL below minimum — throws 400
await env.CACHE.put(key, value, { expirationTtl: 30 }); // WRONG

// ✅ Minimum TTL is 60 seconds
await env.CACHE.put(key, value, { expirationTtl: 60 }); // CORRECT
```

KV is **eventually consistent** — writes propagate globally in ~60 s. Don't use KV for
data that must be immediately consistent (use Durable Objects instead).

---

## 3. Routing — URLPattern vs if/else chains

The W3C `URLPattern` API is built into the Workers runtime. It supports path parameters,
wildcards, and named groups — no dependencies needed.

```typescript
// ❌ Anti-pattern: brittle, hard to maintain
if (url.pathname === '/api/images') { ... }
else if (url.pathname.startsWith('/api/images/') && method === 'GET') { ... }

// ✅ Best practice: declarative URLPattern router
const router = new Router<Env>();
router.get('/api/images',           listHandler);
router.get('/api/images/:id',       getHandler);    // :id captured as named group
router.post('/api/images/upload',   uploadHandler);
router.delete('/api/images/:id',    deleteHandler);

// In the handler, params.id is the captured value
imagesRouter.get('/api/images/:id', async (_req, env, _ctx, { id }) => {
  const record = await env.DB.prepare('SELECT * FROM images WHERE id = ?').bind(id).first();
  ...
});
```

---

## 4. Middleware Pattern

Chain middleware functions: each either short-circuits with a Response or calls `next()`.

```
Request
  → CORS preflight check      (might return 204 early)
  → Auth verification          (returns 401 if invalid)
  → Rate limit check           (returns 429 if exceeded)
  → Route dispatch             (returns the actual result)
```

```typescript
// index.ts pattern
export default {
  async fetch(request, env, ctx) {
    // 1. CORS preflight — must be first so the browser's OPTIONS request works
    const preflight = handlePreflight(request);
    if (preflight) return preflight;

    // 2. Auth — reject all non-authenticated requests here, not inside each route
    const authError = await verifyApiKey(request, env);
    if (authError) return authError;

    // 3. Rate limit — after auth, so bots can't hammer the check endpoint
    const rateLimitError = await checkRateLimit(request, env);
    if (rateLimitError) return rateLimitError;

    // 4. Route dispatch
    const response = await router.handle(request, env, ctx);
    return response ?? new Response('Not Found', { status: 404 });
  }
}
```

---

## 5. Security — CORS, Auth, Rate Limiting

### CORS — Never reflect Origin blindly

```typescript
// ❌ Dangerous — allows ANY origin to call your API
response.headers.set('Access-Control-Allow-Origin', request.headers.get('Origin') ?? '*');

// ✅ Explicit allowlist
const ALLOWED_ORIGINS = new Set([
  'http://localhost:3000',
  'https://your-app.pages.dev',
]);

const origin = request.headers.get('Origin') ?? '';
if (ALLOWED_ORIGINS.has(origin)) {
  response.headers.set('Access-Control-Allow-Origin', origin);
  response.headers.set('Vary', 'Origin'); // tells CDN: cache separately per origin
}
```

### Auth — Timing-safe comparison

```typescript
// ❌ Vulnerable to timing attacks — an attacker can measure response time
//    to figure out correct characters one by one
if (providedKey === env.API_SECRET) { ... }

// ✅ Timing-safe: HMAC both values with the same random key, compare MACs
async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const key = await crypto.subtle.generateKey(
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const enc = new TextEncoder();
  const [sigA, sigB] = await Promise.all([
    crypto.subtle.sign('HMAC', key, enc.encode(a)),
    crypto.subtle.sign('HMAC', key, enc.encode(b)),
  ]);
  // Both MACs are the same length regardless of input → safe to compare
  return Buffer.from(sigA).equals(Buffer.from(sigB));
}
```

### Rate Limiting — Hash IPs for GDPR

IP addresses are personal data under GDPR. Hash them before storing:

```typescript
// ❌ Storing the raw IP in KV violates GDPR
await env.CACHE.put(`rate:${clientIp}`, count);

// ✅ One-way hash — cannot reconstruct the IP, but still unique per IP
const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clientIp));
const ipHash  = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2,'0')).join('');
await env.CACHE.put(`rate:${ipHash}`, count, { expirationTtl: 60 });
```

---

## 6. Durable Objects — Global Consistency

A Durable Object is a single-threaded actor that runs in exactly one Cloudflare data
center globally. All requests to the same DO ID are routed to the same instance.

**Use Durable Objects when you need:**
- Globally consistent counters (view counts, seat booking, inventory)
- Distributed locks / coordination
- Real-time collaboration (WebSocket connections)

```typescript
// Creating/getting a DO stub — request is routed to the right DC automatically
const id = env.VIEW_COUNTER.idFromName(imageId); // deterministic from string
const stub = env.VIEW_COUNTER.get(id);
const res = await stub.fetch('http://do/increment');

// Inside the DO — blockConcurrencyWhile prevents races
async increment(): Promise<number> {
  return this.ctx.blockConcurrencyWhile(async () => {
    const current = (await this.ctx.storage.get<number>('count')) ?? 0;
    const next = current + 1;
    await this.ctx.storage.put('count', next); // SQLite-backed, durable
    return next;
  });
}
```

**DO vs KV for counters:**
- KV is eventually consistent — concurrent increments from different PoPs will
  silently overwrite each other. Use KV only for data where some loss is acceptable.
- DOs are strongly consistent — because there's only ever one running instance.

---

## 7. ctx.waitUntil — Non-blocking Work

`ctx.waitUntil(promise)` tells the runtime: "keep this isolate alive until this
Promise settles, even after the Response has been sent."

```typescript
// ❌ If you do cache invalidation AFTER returning the response, the isolate
//    may be killed before it finishes
return Response.json({ ... });
await invalidateCache(); // ← might never run!

// ✅ Register the work BEFORE returning
ctx.waitUntil(invalidateCache()); // runs in background
ctx.waitUntil(logAnalyticsEvent()); // multiple promises OK
return Response.json({ ... }); // response sent immediately
```

Use `ctx.waitUntil` for:
- Cache invalidation
- Analytics/logging
- Sending webhooks
- Incrementing DO counters (when you don't need the result in the response)

---

## 8. Streaming vs Buffering

Workers have a 128 MB memory limit. Never buffer a large R2 object:

```typescript
// ❌ Buffers the entire object into memory — crashes on large files
const obj = await env.IMAGES.get(key);
const buffer = await obj.arrayBuffer(); // ← OOM waiting to happen
return new Response(buffer, { headers });

// ✅ Stream the R2 ReadableStream directly into the Response
const obj = await env.IMAGES.get(key);
if (!obj) return new Response('Not Found', { status: 404 });
return new Response(obj.body, {   // obj.body is a ReadableStream<Uint8Array>
  headers: {
    'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream',
    'Cache-Control': 'public, max-age=31536000, immutable',
  },
});
```

R2's `obj.body` is a Web Streams `ReadableStream`. The Workers runtime pipes it
to the client without ever loading the bytes into the V8 heap.

---

## 9. Testing with vitest-pool-workers

`@cloudflare/vitest-pool-workers` runs tests inside a real `workerd` runtime —
the same engine that powers Cloudflare Workers in production. This means:

- Web APIs (Request, Response, URL, crypto, etc.) are available natively
- Bindings (D1, R2, KV, DO) are simulated by Miniflare
- `import { env, ctx, waitOnExecutionContext } from 'cloudflare:test'` provides
  the binding instances and execution context your worker code expects

### Key patterns

```typescript
// Setup: create D1 tables using batch() — exec() has multi-statement bugs in miniflare
beforeAll(async () => {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS images (...)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_images_date ON images(upload_date DESC)`),
  ]);
});

// Auth helper
function authed(req: Request) {
  req.headers.set('Authorization', 'Bearer test-secret-key');
  req.headers.set('CF-Connecting-IP', '1.2.3.4');
  return req;
}

// Test a route
it('returns 401 for missing key', async () => {
  const req = new Request('http://worker/api/images');
  const res = await worker.fetch(req, env, ctx);
  await waitOnExecutionContext(ctx); // drain all ctx.waitUntil() promises
  expect(res.status).toBe(401);
});
```

### Injecting secrets

Secrets (`env.API_SECRET`) are not in wrangler.toml (never commit secrets).
Inject them via `miniflare.bindings` in vitest.config.mts:

```typescript
miniflare: {
  bindings: { API_SECRET: 'test-secret-key' },
}
```
 

---

## 10. OpenNext Cloudflare Adapter

[OpenNext](https://opennext.js.org/cloudflare) compiles Next.js for the Workers runtime.

### How it works
1. `npx opennextjs-cloudflare build` runs `next build` internally
2. Produces `.open-next/worker.js` — the Workers entrypoint
3. Produces `.open-next/assets/` — static files for Workers Assets
4. `wrangler.jsonc` points `main` at `worker.js` and `assets.directory` at assets

### Accessing bindings in Next.js

```typescript
import { getCloudflareContext } from '@opennextjs/cloudflare';

// Works in: Server Components, Server Actions, Route Handlers
// Does NOT work in: Client Components, middleware (use cookies/headers there)
export async function getServerSideData() {
  const { env } = await getCloudflareContext<CloudflareEnv>();
  // env.MY_KV, env.MY_D1, etc. are available here
}
```

### Dev mode

```typescript
// next.config.ts — REQUIRED for dev mode bindings
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

if (process.env.NODE_ENV === 'development') {
  await initOpenNextCloudflareForDev();
}
```

Without this, `getCloudflareContext()` throws in `next dev`. The init function
starts a local Miniflare instance that simulates the bindings declared in
`wrangler.jsonc`.

### Windows limitation
`npm run preview` (which uses `wrangler dev --minify`) requires the Workers runtime
(`workerd`) which does not run natively on Windows. Options:
- Use **WSL2** (recommended)
- Use **Docker** with a Linux container
- Deploy to a Cloudflare staging environment instead

---

## Quick Reference — Dev Commands

```bash
# edge-gallery Worker
cd edge-gallery
npx wrangler dev                                    # dev server on :8787
npx wrangler d1 execute gallary-db --file=./schema.sql --local  # apply schema locally
npx wrangler d1 execute gallary-db --file=./schema.sql          # apply schema in production
npx wrangler secret put API_SECRET                  # set production secret interactively
npm test                                            # run vitest-pool-workers tests

# gallery-web Next.js app
cd gallery-web
cp .env.local.example .env.local                    # fill in your Worker URL + API key
npm install
npm run dev                                         # Next.js dev on :3000 (with Miniflare bindings)
npm run build && npm run preview                    # test on Workers runtime (WSL required on Windows)
npm run deploy                                      # deploy to Cloudflare Workers
npm run cf-typegen                                  # regenerate cloudflare-env.d.ts from wrangler.jsonc
```
