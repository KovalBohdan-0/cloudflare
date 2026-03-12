// ─── Image Routes ─────────────────────────────────────────────────────────────
//
// BEST PRACTICES demonstrated here:
//   • Input validation & sanitisation at every system boundary
//   • KV cache-aside pattern (read KV → miss → read D1 → write KV)
//   • D1 queries in parallel with Promise.all
//   • R2 streaming — never buffer entire objects into Worker memory
//   • Correct R2 → D1 write order to maintain data consistency
//   • ctx.waitUntil() for non-critical background tasks
//   • Compensating transactions when a two-phase write partially fails

import { Router } from '../router';
import { ApiError, type Env, type ImageRecord } from '../types';

// ── Allowlist — fail-closed on unexpected types ───────────────────────────────
const ALLOWED_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif']);

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB — well below the 128 MB memory limit

const EXTENSIONS: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'image/avif': 'avif',
};

function sanitizeFileName(raw: string): string {
	return raw
		.replace(/[/\\:*?"<>|]/g, '_')
		.replace(/\.\./g, '__')
		.slice(0, 200);
}

export const imagesRouter = new Router();

imagesRouter.get('/api/images', async (request, env) => {
	const url = new URL(request.url);
	const page = Math.max(1, Number(url.searchParams.get('page') ?? '1'));
	const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') ?? '20')));
	const offset = (page - 1) * limit;

	// ── CACHE-ASIDE ───────────────────────────────────────────────────────────
	// KV read first: ~1 ms at the edge, avoids a cross-region D1 round-trip.
	const cacheKey = `list:p${page}:l${limit}`;
	const hit = await env.CACHE.get<unknown>(cacheKey, 'json');
	if (hit) {
		return Response.json(hit, { headers: { 'X-Cache': 'HIT', 'Cache-Control': 'public, max-age=60' } });
	}

	const [rows, totalRow] = await Promise.all([
		env.DB.prepare(
			'SELECT id, file_name, content_type, size_bytes, upload_date, description FROM images ORDER BY upload_date DESC LIMIT ? OFFSET ?',
		)
			.bind(limit, offset)
			.all<ImageRecord>(),
		env.DB.prepare('SELECT COUNT(*) AS total FROM images').first<{ total: number }>(),
	]);

	const total = totalRow?.total ?? 0;
	const body = {
		images: rows.results,
		pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
	};

	// KV minimum expirationTtl is 60 seconds — anything lower throws a 400.
	await env.CACHE.put(cacheKey, JSON.stringify(body), { expirationTtl: 60 });
	return Response.json(body, { headers: { 'X-Cache': 'MISS', 'Cache-Control': 'public, max-age=60' } });
});

imagesRouter.get('/api/images/:id', async (_req, env, ctx, { id }) => {
	const record = await env.DB.prepare('SELECT * FROM images WHERE id = ?').bind(id).first<ImageRecord>();

	if (!record) return Response.json({ error: 'Image not found' }, { status: 404 });

	ctx.waitUntil(incrementViewCount(env, record.file_name));

	return Response.json({ ...record, rawUrl: `/api/images/${id}/raw` });
});

imagesRouter.get('/api/images/:id/views', async (_req, env, _ctx, { id }) => {
	const record = await env.DB.prepare('SELECT file_name FROM images WHERE id = ?').bind(id).first<Pick<ImageRecord, 'file_name'>>();

	if (!record) return Response.json({ error: 'Image not found' }, { status: 404 });

	const doId = env.VIEW_COUNTER.idFromName(record.file_name);
	const stub = env.VIEW_COUNTER.get(doId);
	const res = await stub.fetch('http://do/count');
	const { count } = await res.json<{ count: number }>();

	return Response.json({ imageId: id, viewCount: count });
});

imagesRouter.get('/api/images/:id/raw', async (_req, env, _ctx, { id }) => {
	const record = await env.DB.prepare('SELECT file_name, content_type FROM images WHERE id = ?')
		.bind(id)
		.first<Pick<ImageRecord, 'file_name' | 'content_type'>>();

	if (!record) return Response.json({ error: 'Image not found' }, { status: 404 });

	const obj = await env.IMAGES.get(record.file_name);
	if (!obj) return Response.json({ error: 'Image data not found in storage' }, { status: 404 });

	return new Response(obj.body, {
		headers: {
			'Content-Type': record.content_type,
			'Content-Length': String(obj.size),
			'Cache-Control': 'public, max-age=31536000, immutable',
			ETag: obj.httpEtag,
		},
	});
});

imagesRouter.post('/api/images/upload', async (request, env, ctx) => {
	// ── Validate at the system boundary ──────────────────────────────────────
	const contentType = request.headers.get('Content-Type') ?? '';
	if (!ALLOWED_TYPES.has(contentType)) {
		return Response.json({ error: `Unsupported type. Allowed: ${[...ALLOWED_TYPES].join(', ')}` }, { status: 415 });
	}

	const contentLength = parseInt(request.headers.get('Content-Length') ?? '0', 10);
	if (contentLength > MAX_BYTES) {
		return Response.json({ error: `File too large. Max: ${MAX_BYTES / 1024 / 1024} MB` }, { status: 413 });
	}

	const rawName = request.headers.get('X-File-Name') ?? `upload_${Date.now()}.${EXTENSIONS[contentType]}`;
	const fileName = sanitizeFileName(rawName);

	try {
		await env.IMAGES.put(fileName, request.body, {
			httpMetadata: { contentType },
			customMetadata: { uploadedAt: new Date().toISOString() },
		});

		const inserted = await env.DB.prepare(
			'INSERT INTO images (file_name, content_type, size_bytes) VALUES (?, ?, ?) RETURNING id, upload_date',
		)
			.bind(fileName, contentType, contentLength || 0)
			.first<{ id: number; upload_date: string }>();

		await env.CACHE.put('LATEST_IMAGE', fileName, { expirationTtl: 3600 });
		ctx.waitUntil(invalidateListCache(env));

		return Response.json({ success: true, id: inserted!.id, fileName, uploadDate: inserted!.upload_date }, { status: 201 });
	} catch (err: unknown) {
		try {
			await env.IMAGES.delete(fileName);
		} catch {
			console.error(`R2 cleanup failed for '${fileName}' — manual cleanup needed`);
		}
		throw err;
	}
});

imagesRouter.delete('/api/images/:id', async (_req, env, ctx, { id }) => {
	const record = await env.DB.prepare('SELECT file_name FROM images WHERE id = ?').bind(id).first<Pick<ImageRecord, 'file_name'>>();

	if (!record) return Response.json({ error: 'Image not found' }, { status: 404 });

	await env.IMAGES.delete(record.file_name);
	await env.DB.prepare('DELETE FROM images WHERE id = ?').bind(id).run();

	ctx.waitUntil(invalidateListCache(env));
	return new Response(null, { status: 204 });
});

async function incrementViewCount(env: Env, fileName: string): Promise<void> {
	const stub = env.VIEW_COUNTER.get(env.VIEW_COUNTER.idFromName(fileName));
	await stub.fetch('http://do/increment');
}

async function invalidateListCache(env: Env): Promise<void> {
	const { keys } = await env.CACHE.list({ prefix: 'list:' });
	await Promise.all(keys.map((k) => env.CACHE.delete(k.name)));
}
