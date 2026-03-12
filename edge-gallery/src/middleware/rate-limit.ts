import type { Env } from '../types';

const LIMIT = 60;
const WINDOW_SECS = 60;

async function hashIp(ip: string): Promise<string> {
	const data = new TextEncoder().encode(`rl:${ip}`);
	const hash = await crypto.subtle.digest('SHA-256', data);
	return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function checkRateLimit(request: Request, env: Env): Promise<Response | null> {
	const limit = env.ENVIRONMENT === 'development' ? 1000 : LIMIT;
	const windowSecs = WINDOW_SECS;

	const ip = request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For')?.split(',')[0].trim() ?? 'unknown';

	const key = `rl:${await hashIp(ip)}`;
	const raw = await env.CACHE.get(key);
	const count = raw ? parseInt(raw, 10) : 0;

	if (count >= LIMIT) {
		return Response.json(
			{ error: 'Too Many Requests', retryAfter: WINDOW_SECS },
			{
				status: 429,
				headers: {
					'Retry-After': String(WINDOW_SECS),
					'X-RateLimit-Limit': String(LIMIT),
					'X-RateLimit-Remaining': '0',
					'X-RateLimit-Reset': String(Math.floor(Date.now() / 1000) + WINDOW_SECS),
				},
			},
		);
	}

	await env.CACHE.put(key, String(count + 1), { expirationTtl: WINDOW_SECS });
	return null;
}
