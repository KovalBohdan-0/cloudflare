// ─── Shared Env / Domain Types ───────────────────────────────────────────────
//
// BEST PRACTICE: Centralise your Env interface in one file and import it
// everywhere. After every wrangler.toml change run `npx wrangler types` so that
// worker-configuration.d.ts stays in sync with these types.

export interface Env {
	// ── Storage — no internet egress fees ──────────────────────────────────
	DB: D1Database; // SQL metadata store
	IMAGES: R2Bucket; // Binary blob store
	CACHE: KVNamespace; // Fast edge key-value cache

	// ── Compute — stateful, single-threaded, globally consistent ───────────
	VIEW_COUNTER: DurableObjectNamespace; // Real-time per-image view counts

	// ── Environment vars (wrangler.toml [vars] or `wrangler secret put`) ───
	ENVIRONMENT: string; // "development" | "production"
	API_SECRET: string; // Set via:  npx wrangler secret put API_SECRET
}

// ─── Database Row Types ───────────────────────────────────────────────────────

export interface ImageRecord {
	id: number;
	file_name: string;
	content_type: string;
	size_bytes: number;
	upload_date: string;
	description: string | null;
}

// ─── Typed HTTP Errors ────────────────────────────────────────────────────────
//
// BEST PRACTICE: Use a typed error class instead of ad-hoc Response.json().
// This lets you throw anywhere and handle everything in one place (index.ts).

export class ApiError extends Error {
	constructor(
		public readonly statusCode: number,
		message: string,
	) {
		super(message);
		this.name = 'ApiError';
	}
}
