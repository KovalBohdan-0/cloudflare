import './env.js'; 
import { env } from './env.js';
import express from 'express';
import { cors } from './middleware/cors.js';
import { requireAuth } from './middleware/auth.js';
import { storageRouter } from './routes/storage.js';
import { imagesRouter } from './routes/images.js';
import { aiRouter } from './routes/ai.js';

const app = express();

app.use(cors); 
app.use(express.json({ limit: '1mb' })); 

app.get('/status', (_req, res) => {
  res.json({
    status: 'ok',
    environment: env.NODE_ENV,
    cloudflareServices: {
      r2: {
        configured: !!(env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY),
        bucket: env.R2_BUCKET_NAME || null,
        note: '90% off bandwidth vs AWS S3 (zero egress fee)',
      },
      images: {
        configured: !!(env.CF_API_TOKEN && env.CF_ACCOUNT_ID),
        note: '70% off asset management vs Cloudinary/Imgix',
      },
      aiGateway: {
        configured: !!(env.CF_AI_GATEWAY_ID && env.CF_ACCOUNT_ID),
        gatewayId: env.CF_AI_GATEWAY_ID || null,
        providers: {
          openai: !!env.OPENAI_API_KEY,
          anthropic: !!env.ANTHROPIC_API_KEY,
        },
        note: '30% off API token costs via response caching',
      },
    },
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', requireAuth);
app.use('/api/storage', storageRouter);
app.use('/api/images', imagesRouter);
app.use('/api/ai', aiRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[express-backend]', err);
  const message = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ error: message });
});

app.listen(env.PORT, () => {
  console.log(`[express-backend] listening on http://localhost:${env.PORT}`);
  console.log(`[express-backend] environment: ${env.NODE_ENV}`);
  console.log('[express-backend] routes:');
  console.log('  GET    /status             — health + CF service status');
  console.log('  GET    /api/storage        — list R2 objects');
  console.log('  POST   /api/storage/upload — upload to R2');
  console.log('  GET    /api/storage/:key   — stream from R2');
  console.log('  DELETE /api/storage/:key   — delete from R2');
  console.log('  GET    /api/storage/:key/presigned — R2 presigned URL');
  console.log('  POST   /api/images/upload  — upload to CF Images');
  console.log('  GET    /api/images         — list CF Images');
  console.log('  GET    /api/images/:id     — get CF image metadata');
  console.log('  DELETE /api/images/:id     — delete CF image');
  console.log('  POST   /api/ai/chat        — chat via AI Gateway (OpenAI compat)');
  console.log('  POST   /api/ai/anthropic   — Claude via AI Gateway');
  console.log('  GET    /api/ai/models      — list providers + gateway config');
});

export default app;
