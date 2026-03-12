// ─── ViewCounter Durable Object ───────────────────────────────────────────────
//
// BEST PRACTICE: Durable Objects for globally-consistent stateful coordination.
//
// Why NOT KV for a counter?
//   KV is eventually consistent — concurrent increments from multiple edge
//   locations can overwrite each other. You'd see a counter that barely moves
//   under traffic.
//
// Why Durable Objects work:
//   Each DO instance is a single-threaded entity running in exactly ONE
//   Cloudflare data centre worldwide. All requests to the same instance are
//   serialised. This makes atomic increments trivially correct.
//
// Usage pattern:
//   const id = env.VIEW_COUNTER.idFromName(fileName); // stable ID per image
//   const stub = env.VIEW_COUNTER.get(id);
//   await stub.fetch('http://do/increment');

export class ViewCounter implements DurableObject {
	private state: DurableObjectState;

	constructor(state: DurableObjectState, _env: unknown) {
		this.state = state;
	}

	async fetch(request: Request): Promise<Response> {
		const { pathname } = new URL(request.url);

		switch (pathname) {
			case '/increment': {
				// blockConcurrencyWhile serialises the read-modify-write cycle so
				// concurrent /increment calls can never race and lose an update.
				const newCount = await this.state.blockConcurrencyWhile(async () => {
					const current = (await this.state.storage.get<number>('count')) ?? 0;
					const next = current + 1;
					await this.state.storage.put('count', next);
					return next;
				});
				return Response.json({ count: newCount });
			}

			case '/count': {
				const count = (await this.state.storage.get<number>('count')) ?? 0;
				return Response.json({ count });
			}

			default:
				return new Response('Not Found', { status: 404 });
		}
	}
}
