// ─── Standards-Based URL Router ──────────────────────────────────────────────
//
// BEST PRACTICE: Replace if/else chains with a proper router.
// - URLPattern is a W3C standard available in the Workers runtime.
// - Routes are registered declaratively; matching order is explicit.
// - Params (e.g. /images/:id) are extracted automatically.
//
// ApiErrors thrown inside handlers are converted to proper HTTP Responses here
// so they never become unhandled Promise rejections in the execution context.
// Non-ApiErrors still propagate to the global handler in index.ts.

import { ApiError } from './types';
import type { Env } from './types';

export type RouteHandler = (
	request: Request,
	env: Env,
	ctx: ExecutionContext,
	params: Record<string, string>,
) => Promise<Response> | Response;

interface Route {
	method: string;
	pattern: URLPattern;
	handler: RouteHandler;
}

export class Router {
	private readonly routes: Route[] = [];

	private add(method: string, pathname: string, handler: RouteHandler): this {
		this.routes.push({
			method: method.toUpperCase(),
			pattern: new URLPattern({ pathname }),
			handler,
		});
		return this;
	}

	get(pathname: string, handler: RouteHandler): this {
		return this.add('GET', pathname, handler);
	}

	post(pathname: string, handler: RouteHandler): this {
		return this.add('POST', pathname, handler);
	}

	delete(pathname: string, handler: RouteHandler): this {
		return this.add('DELETE', pathname, handler);
	}

	// Returns null if no route matches, allowing callers to chain routers.
	async handle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response | null> {
		const url = new URL(request.url);
		const method = request.method.toUpperCase();

		for (const route of this.routes) {
			if (route.method !== method) continue;
			const match = route.pattern.exec(url);
			if (match) {
				const params = match.pathname.groups as Record<string, string>;
				try {
					return await route.handler(request, env, ctx, params);
				} catch (err) {
					if (err instanceof ApiError) {
						// Convert to a proper Response so the rejection never escapes
						// the execution context as "unhandled".
						return Response.json({ error: err.message }, { status: err.statusCode });
					}
					throw err; // non-ApiErrors bubble up to index.ts global handler
				}
			}
		}

		return null; // caller decides what "not found" means
	}
}
