// ─── Edge Gallery Worker Tests ────────────────────────────────────────────────
//
// Uses @cloudflare/vitest-pool-workers which runs tests inside the real
// Workers runtime (workerd), giving accurate runtime behaviour for things like
// WebCrypto, Streams, and URL parsing.
//
// Bindings are configured in vitest.config.mts (miniflare.bindings for secrets;
// wrangler.toml for the rest).

import { env, createExecutionContext, waitOnExecutionContext, SELF } from 'cloudflare:test';
import { beforeAll, describe, it, expect } from 'vitest';
import worker from '../src/index';

// Correctly typed incoming request for the Workers runtime.
const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

const TEST_API_KEY = 'test-secret-key'; // matches vitest.config.mts miniflare binding

// ── Test setup — apply D1 schema before any tests run ────────────────────────
// In production the schema is applied with `wrangler d1 execute`.
// In the test environment (miniflare), the D1 is a fresh SQLite instance, so
// we create the tables here programmatically using batch() for multiple statements.
beforeAll(async () => {
	await env.DB.batch([
		env.DB.prepare(
			"CREATE TABLE IF NOT EXISTS images (id INTEGER PRIMARY KEY AUTOINCREMENT, file_name TEXT NOT NULL UNIQUE, content_type TEXT NOT NULL DEFAULT 'image/jpeg', size_bytes INTEGER NOT NULL DEFAULT 0, upload_date TEXT NOT NULL DEFAULT (datetime('now')), description TEXT)",
		),
		env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_images_date ON images (upload_date DESC)'),
	]);
});

function authed(url: string, init: RequestInit = {}): Request {
	return new IncomingRequest(url, {
		...init,
		headers: {
			...init.headers,
			Authorization: `Bearer ${TEST_API_KEY}`,
		},
	});
}

// ─── /status ─────────────────────────────────────────────────────────────────

describe('/status', () => {
	it('returns 200 with OK body (unit style)', async () => {
		const req = new IncomingRequest('http://example.com/status');
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);

		expect(res.status).toBe(200);
		const body = await res.json<{ status: string }>();
		expect(body.status).toBe('ok');
	});

	it('returns 200 with OK body (integration style)', async () => {
		const res = await SELF.fetch('https://example.com/status');
		expect(res.status).toBe(200);
		const body = await res.json<{ status: string }>();
		expect(body.status).toBe('ok');
	});
});

// ─── Auth ─────────────────────────────────────────────────────────────────────

describe('Authentication', () => {
	it('rejects /api/* requests with no Authorization header', async () => {
		const req = new IncomingRequest('http://example.com/api/images');
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(401);
	});

	it('rejects /api/* requests with a wrong Bearer token', async () => {
		const req = new IncomingRequest('http://example.com/api/images', {
			headers: { Authorization: 'Bearer wrong-key' },
		});
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(401);
	});

	it('accepts /api/* requests with the correct Bearer token', async () => {
		// D1 schema is applied in beforeAll; empty images table returns empty list.
		const req = authed('http://example.com/api/images');
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(200);
		const body = await res.json<{ images: unknown[]; pagination: { total: number } }>();
		expect(Array.isArray(body.images)).toBe(true);
		expect(body.pagination.total).toBe(0);
	});
});

// ─── CORS ─────────────────────────────────────────────────────────────────────

describe('CORS', () => {
	it('handles OPTIONS preflight without auth', async () => {
		const req = new IncomingRequest('http://example.com/api/images', {
			method: 'OPTIONS',
			headers: { Origin: 'http://localhost:3000' },
		});
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(204);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:3000');
	});

	it('blocks unlisted origins', async () => {
		const req = new IncomingRequest('http://example.com/status', {
			headers: { Origin: 'https://evil.example.com' },
		});
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		const acao = res.headers.get('Access-Control-Allow-Origin') ?? '';
		expect(acao).not.toBe('https://evil.example.com');
	});
});

// ─── 404 ─────────────────────────────────────────────────────────────────────

describe('Unknown routes', () => {
	it('returns 404 for unknown public paths', async () => {
		const req = new IncomingRequest('http://example.com/nonexistent');
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(404);
	});
});

// ─── Upload validation ────────────────────────────────────────────────────────

describe('Upload validation', () => {
	it('rejects uploads with unsupported Content-Type', async () => {
		const req = authed('http://example.com/api/images/upload', {
			method: 'POST',
			headers: { 'Content-Type': 'text/plain' },
			body: 'not an image',
		});
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(415);
	});

	it('rejects uploads exceeding the size limit', async () => {
		const req = authed('http://example.com/api/images/upload', {
			method: 'POST',
			headers: {
				'Content-Type': 'image/png',
				'Content-Length': String(11 * 1024 * 1024), // 11 MB > 10 MB limit
			},
			body: new Uint8Array(0),
		});
		const ctx = createExecutionContext();
		const res = await worker.fetch(req, env, ctx);
		await waitOnExecutionContext(ctx);
		expect(res.status).toBe(413);
	});
});
