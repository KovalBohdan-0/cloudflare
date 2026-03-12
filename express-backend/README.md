# express-backend — Node.js + Cloudflare Services (no Cloudflare hosting required)

This backend runs on **any** Node.js host — Railway, Render, AWS EC2, a VPS, your laptop — yet
uses Cloudflare services for storage, image management, and AI proxying.

The goal is to show that Cloudflare's cost and performance advantages are not tied to hosting
on Cloudflare Workers or Pages. They are regular HTTP APIs accessible from anywhere.

---

## Why Cloudflare services from an external server?

| Service | Primary Saving | Best For |
|---|---|---|
| **R2** | **90% off** bandwidth vs S3 | Public assets, downloads, backups |
| **Images** | **70% off** asset management vs Cloudinary | E-commerce, blogs, social apps |
| **AI Gateway** | **~30% off** API tokens (via caching) | LLM-powered apps (OpenAI / Claude) |
| **DNS / Proxy** | **95% off** security vs AWS WAF/Shield | Any site with DDoS/bot concerns |

### R2 — Zero egress fees
AWS S3 charges ~$90 per TB of outbound transfer. Cloudflare R2 charges **$0** for egress.
R2 uses the S3-compatible API, so you swap one `endpoint` URL in `@aws-sdk/client-s3` and
your existing S3 code works unchanged.

```
AWS S3:  https://s3.amazonaws.com
R2:      https://<ACCOUNT_ID>.r2.cloudflarestorage.com
```

### Cloudflare Images — CDN-managed images without the vendor lock-in price
Cloudinary and Imgix charge per transformation or per GB stored. Cloudflare Images gives you
up to 100 on-the-fly variants per uploaded image, automatic WebP/AVIF conversion, and global
CDN delivery — all for a flat monthly fee that works out ~70% cheaper at scale.

Upload via REST API from any server. Images are served directly from `imagedelivery.net` —
no requests hit your origin server.

### AI Gateway — Cache, log, and rate-limit your LLM calls
The gateway sits between your code and the provider (OpenAI / Anthropic / etc.) and:
- **Caches** identical requests — same prompt = free cached response, no tokens billed
- **Logs** every request in Cloudflare's dashboard — no extra observability stack
- **Rate-limits** — prevent runaway costs from loops or abuse
- **Falls back** — if one provider is down, re-route to another in the dashboard

To use it, you change **one line** in your OpenAI SDK setup:

```typescript
// Before (direct to OpenAI):
const client = new OpenAI({ apiKey: 'sk-...' });

// After (through AI Gateway — same SDK, same code everywhere else):
const client = new OpenAI({
  apiKey: 'sk-...',
  baseURL: `https://gateway.ai.cloudflare.com/v1/${ACCOUNT_ID}/${GATEWAY_ID}/compat`,
  defaultHeaders: { 'cf-aig-authorization': `Bearer ${CF_API_TOKEN}` },
});
```

---

## Pros & Cons

Pros:
- **Low egress costs:** R2's zero egress model dramatically reduces bandwidth bills compared to S3.
- **Edge delivery without edge hosting:** Images are served from Cloudflare's CDN (imagedelivery.net) so delivery cost and latency are low even if your origin is elsewhere.
- **Unified AI routing & caching:** AI Gateway can reduce provider token costs and add rate limiting and logging with minimal code changes.
- **Familiar APIs:** R2 is S3-compatible and Cloudflare Images uses a simple REST API — easy to integrate into existing apps.

Cons:
- **Vendor lock-in for features:** Relying on Cloudflare-specific features (Images transforms, AI Gateway) makes migration to another provider non-trivial.
- **Cross-service permissions:** Managing API tokens and scoped R2 keys requires careful IAM/token setup.
- **Latency for control-plane ops:** Management operations (list images, modify gateway) hit Cloudflare's control plane and can be slower than local ops.
- **Billing surface sprawl:** While egress is cheap, you still manage multiple services and billing lines (Images, R2, AI Gateway), which can complicate cost tracking.

---

## Installation

### Prerequisites
- Node.js 18 LTS or later (native `fetch` and `FormData` required)
- A Cloudflare account (free tier works for R2 and AI Gateway)

### Steps

1. **Install dependencies:**

   ```bash
   cd express-backend
   npm install
   ```

2. **Copy and edit the environment file:**

   ```bash
   cp .env.example .env
   # Edit .env with your Cloudflare credentials (see comments in the file)
   ```

3. **Start the dev server:**

   ```bash
   npm run dev
   ```
   The server starts on `http://localhost:3000` (or `PORT` from `.env`).

4. **Type-check without running:**

   ```bash
   npm run typecheck
   ```

5. **Build for production:**

   ```bash
   npm run build   # compiles TypeScript → dist/
   node dist/index.js
   ```

---

## Cloudflare Setup (one-time)

### R2 bucket
1. Cloudflare dashboard → **R2** → **Create bucket** → choose a name and set it in `R2_BUCKET_NAME`.
2. **R2** → **Manage R2 API Tokens** → **Create API Token** with *Object Read & Write* on your bucket.
3. Copy the **Access Key ID** and **Secret Access Key** into `.env`.
4. Optionally enable *Allow Public Access* on the bucket and copy the `r2.dev` URL into `R2_PUBLIC_URL`.

### Cloudflare Images
1. Dashboard → **Images** → ensure Images is enabled on your account.
2. The **CF_API_TOKEN** you created above needs *Cloudflare Images:Edit* permission.
3. Find `CF_IMAGES_ACCOUNT_HASH` by uploading any image via the dashboard and copying the hash from the delivery URL.

### AI Gateway
1. Dashboard → **AI** → **AI Gateway** → **Create**.
2. Give it a name (the slug becomes `CF_AI_GATEWAY_ID`).
3. Optionally configure caching, rate limits, or fallbacks in the dashboard.
4. Add your provider API keys to `.env` (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`).

---

## API Reference

All `/api/*` routes require `Authorization: Bearer <API_SECRET>` header.

### Status (public)
| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/status` | Health check + CF service configuration |

### R2 Storage
| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/storage` | List objects (`?prefix=&maxKeys=&cursor=`) |
| `POST` | `/api/storage/upload` | Upload file (multipart `file` field) |
| `GET` | `/api/storage/:key` | Stream object (supports `Range`) |
| `DELETE` | `/api/storage/:key` | Delete object |
| `GET` | `/api/storage/:key/presigned` | Presigned GET URL (`?expiresIn=3600`) |

### Cloudflare Images
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/images/upload` | Upload image (multipart `file` field) |
| `GET` | `/api/images` | List images (`?page=&perPage=`) |
| `GET` | `/api/images/:id` | Get image metadata + variants |
| `DELETE` | `/api/images/:id` | Delete image |

Uploaded images are **served directly from Cloudflare's CDN** (`imagedelivery.net`) — no
bandwidth passes through this server on delivery.

### AI Gateway
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/ai/chat` | Chat completions (OpenAI-compat, all providers) |
| `POST` | `/api/ai/anthropic` | Direct Anthropic Claude via provider endpoint |
| `GET` | `/api/ai/models` | List providers + gateway configuration |

#### Chat body
```json
{
  "model": "openai/gpt-4o",
  "messages": [{ "role": "user", "content": "Hello!" }],
  "stream": false,
  "cacheTtl": 300,
  "temperature": 0.7,
  "max_tokens": 1024
}
```

Supported model prefixes for the unified endpoint:
- `openai/` — OpenAI GPT models
- `anthropic/` — Anthropic Claude
- `workers-ai/` — Cloudflare Workers AI (free tier)

---

## Project structure

```
express-backend/
├── .env.example          ← template — copy to .env
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts          ← Express app + server start
    ├── env.ts            ← Typed, validated environment variables
    ├── middleware/
    │   ├── auth.ts       ← Timing-safe Bearer token auth
    │   └── cors.ts       ← CORS allowlist
    └── routes/
        ├── storage.ts    ← R2 (list / upload / stream / delete / presign)
        ├── images.ts     ← Cloudflare Images (upload / list / get / delete)
        └── ai.ts         ← AI Gateway (chat / anthropic / models)
```

---

## Security notes

- **Secrets in `.env` only** — never commit `.env`; use platform secret storage in production.
- **Timing-safe auth** — `auth.ts` uses `crypto.timingSafeEqual` to prevent timing attacks.
- **Input sanitisation** — R2 keys are sanitised to prevent path traversal.
- **Image ID validation** — CF Images IDs are validated with a strict regex before forwarding.
- **File size limits** — multer limits uploads (25 MB for R2, 10 MB for CF Images).
- **CORS allowlist** — only origins in `ALLOWED_ORIGINS` / `CORS_ORIGIN` env var receive CORS headers.
