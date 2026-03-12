async function timingSafeEqual(a: string, b: string): Promise<boolean> {
	const enc = new TextEncoder();

	const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);

	const [macA, macB] = await Promise.all([crypto.subtle.sign('HMAC', key, enc.encode(a)), crypto.subtle.sign('HMAC', key, enc.encode(b))]);

	const bytesA = new Uint8Array(macA);
	const bytesB = new Uint8Array(macB);

	let equal = bytesA.length === bytesB.length;
	for (let i = 0; i < bytesA.length; i++) {
		if (bytesA[i] !== bytesB[i]) equal = false;
	}
	return equal;
}

export async function verifyApiKey(request: Request, secret: string): Promise<boolean> {
	const authHeader = request.headers.get('Authorization');
	if (!authHeader?.startsWith('Bearer ')) return false;
	const provided = authHeader.slice(7).trim();

	if (!provided) return false;
	const normalizedSecret = typeof secret === 'string' ? secret.trim() : '';

	if (!normalizedSecret) return false;

	if (provided === normalizedSecret) return true;

	return timingSafeEqual(provided, normalizedSecret);
}

export function unauthorized(): Response {
	return Response.json(
		{ error: 'Unauthorized', message: 'A valid Bearer API key is required.' },
		{ status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="edge-gallery"' } },
	);
}
