import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
	test: {
		poolOptions: {
			workers: {
				wrangler: { configPath: './wrangler.toml' },
				miniflare: {
					// Inject test values for secrets that wrangler.toml cannot contain.
					// In real CI, use `wrangler secret put API_SECRET` instead.
					bindings: {
						API_SECRET: 'test-secret-key',
					},
				},
			},
		},
	},
});
