const ALLOWED_ORIGINS = new Set([
	'http://localhost:3000', // Next.js dev server
	'http://localhost:8788', // `wrangler dev` preview
	'https://gallery-web.workers.dev', // ← replace with your production domain
]);

export function getCorsHeaders(origin: string | null): Record<string, string> {
	const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : '';
	return {
		'Access-Control-Allow-Origin': allowed,
		'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
		'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-File-Name',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin',
	};
}

export function handlePreflight(request: Request): Response | null {
	if (request.method !== 'OPTIONS') return null;
	const origin = request.headers.get('Origin');
	return new Response(null, { status: 204, headers: getCorsHeaders(origin) });
}

export function withCors(response: Response, request: Request): Response {
	const origin = request.headers.get('Origin');
	const headers = new Headers(response.headers);
	for (const [key, value] of Object.entries(getCorsHeaders(origin))) {
		headers.set(key, value);
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}
