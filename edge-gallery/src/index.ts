// ════════════════════════════════════════════════════════════════════════════
// Edge Gallery — Cloudflare Worker (Best Practices Demo)
// ════════════════════════════════════════════════════════════════════════════
//
// Architecture:
//   • Router     — URLPattern-based, no if/else chains
//   • Middleware — CORS (explicit allowlist), Auth (timing-safe), Rate Limiting
//   • D1         — SQL metadata, prepared statements, Promise.all parallelism
//   • R2         — Binary blobs, streamed (never buffered)
//   • KV         — Cache-aside pattern with TTL
//   • DO         — Real-time view counters (globally consistent)
//   • waitUntil  — Non-blocking background work
//
// Run `npx wrangler types` after wrangler.toml changes to regenerate types.

import { Router } from './router';
import { imagesRouter } from './routes/images';
import { handlePreflight, withCors } from './middleware/cors';
import { verifyApiKey, unauthorized } from './middleware/auth';
import { checkRateLimit } from './middleware/rate-limit';
import { ApiError } from './types';

// ── Export Durable Object ─────────────────────────────────────────────────────
// BEST PRACTICE: DO classes MUST be exported from the main entrypoint.
// Wrangler reads this export to register the class with the Workers runtime.
export { ViewCounter } from './durable-objects/ViewCounter';

// ── Environment Interface ─────────────────────────────────────────────────────
// Re-exported so downstream code (routes, tests) can import from one place.
export type { Env } from './types';

const router = new Router();

// Public health endpoint — no auth required.
router.get('/status', (req, env) => {
	const url = new URL(req.url);
	const debug = url.searchParams.get('__debug') === '1' && env.ENVIRONMENT === 'development';
	const base = {
		status: 'ok',
		environment: env.ENVIRONMENT,
		services: { db: !!env.DB, storage: !!env.IMAGES, cache: !!env.CACHE },
		timestamp: new Date().toISOString(),
	} as Record<string, unknown>;

	if (debug) {
		base['_debug'] = {
			apiSecretPresent: typeof env.API_SECRET === 'string',
			apiSecretLength: typeof env.API_SECRET === 'string' ? env.API_SECRET.length : 0,
		};
	}

	return Response.json(base);
});

// ── Main Worker Export ────────────────────────────────────────────────────────
export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		// Debug: masked secret info to help diagnose auth issues in dev.
		try {
			// Avoid printing secrets; only show presence and length.
			// eslint-disable-next-line no-console
			console.log('[worker] env.API_SECRET present:', typeof env.API_SECRET === 'string' ? `len=${env.API_SECRET.length}` : 'missing');
		} catch {}

		// ── 1. CORS preflight ─────────────────────────────────────────────────
		// Must run before auth: browsers send OPTIONS without an Authorization
		// header, so auth must never block the preflight path.
		const preflight = handlePreflight(request);
		if (preflight) return preflight;

		// ── 2. Auth gate for /api/* ───────────────────────────────────────────
		// /status is intentionally public. Browser image requests to
		// `/api/images/:id/raw` must also be public so `<img src=...>` can load
		// without an Authorization header. Only protect other API paths.
		const url = new URL(request.url);
		if (url.pathname.startsWith('/api/')) {
			const isRawImageGet = request.method === 'GET' && /^\/api\/images\/\d+\/raw$/.test(url.pathname);
			if (!isRawImageGet) {
				const authed = await verifyApiKey(request, env.API_SECRET);
				if (!authed) return withCors(unauthorized(), request);

				// ── 3. Rate limiting (after auth to prevent quota exhaustion by crawlers)
				const limited = await checkRateLimit(request, env);
				if (limited) return withCors(limited, request);
			}
		}

		// ── 4. Route dispatch ────────────────────────────────────────────────────
		try {
			const response =
				(await imagesRouter.handle(request, env, ctx)) ??
				(await router.handle(request, env, ctx)) ??
				Response.json({ error: 'Not Found' }, { status: 404 });

			return withCors(response, request);
		} catch (error: unknown) {
			if (error instanceof ApiError) {
				return withCors(Response.json({ error: error.message }, { status: error.statusCode }), request);
			}

			// BEST PRACTICE: Never expose internal stack traces in production.
			console.error('[worker] unhandled error:', error);
			return withCors(
				Response.json(
					{
						error: env.ENVIRONMENT === 'development' ? String(error) : 'Internal Server Error',
					},
					{ status: 500 },
				),
				request,
			);
		}
	},
};
