import { Router } from 'express';
import OpenAI from 'openai';
import { env } from '../env.js';

function makeOpenAIClient(cacheTtl?: number): OpenAI {
  const headers: Record<string, string> = {
    'cf-aig-authorization': `Bearer ${env.CF_API_TOKEN}`,
  };

  if (cacheTtl !== undefined) {
    headers['cf-aig-cache-ttl'] = String(cacheTtl);
  }

  return new OpenAI({
    apiKey: env.OPENAI_API_KEY || 'no-key-provided',
    baseURL: `https://gateway.ai.cloudflare.com/v1/${env.CF_ACCOUNT_ID}/${env.CF_AI_GATEWAY_ID}/compat`,
    defaultHeaders: headers,
  });
}

const ALLOWED_MODELS = new Set([
  'openai/gpt-4o',
  'openai/gpt-4o-mini',
  'anthropic/claude-opus-4-5',
  'gpt-4o',
]);

export const aiRouter = Router();

aiRouter.post('/chat', async (req, res) => {
  const { model, messages, stream = false, cacheTtl, temperature, max_tokens } = req.body as {
    model?: string;
    messages?: unknown[];
    stream?: boolean;
    cacheTtl?: number;
    temperature?: number;
    max_tokens?: number;
  };

  if (!model || !ALLOWED_MODELS.has(model)) {
    res.status(400).json({
      error: 'Invalid or unsupported model',
      allowedModels: [...ALLOWED_MODELS],
    });
    return;
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: '"messages" must be a non-empty array' });
    return;
  }

  if (messages.length > 100) {
    res.status(400).json({ error: 'Too many messages (max 100)' });
    return;
  }

  if (!env.OPENAI_API_KEY && !model.startsWith('workers-ai/')) {
    res.status(503).json({ error: 'OPENAI_API_KEY is not configured on this server' });
    return;
  }

  const ttl = cacheTtl !== undefined ? Math.max(0, Math.min(604800, cacheTtl)) : 300; // Default 5 min cache
  const client = makeOpenAIClient(ttl);

  try {
    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const completion = await client.chat.completions.create({
        model,
        messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
        stream: true,
        temperature,
        max_tokens,
      });

      for await (const chunk of completion) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
      res.write('data: [DONE]\n\n');
      res.end();
    } else {
      const completion = await client.chat.completions.create({
        model,
        messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
        temperature,
        max_tokens,
      });

      res.json({
        ...completion,
        _cf: {
          service: 'AI Gateway',
          gateway: env.CF_AI_GATEWAY_ID,
          cacheTtl: ttl,
          note: 'Identical prompts served from cache — no provider tokens billed',
        },
      });
    }
  } catch (err) {
    if (err instanceof OpenAI.APIError) {
      res.status(err.status ?? 500).json({ error: err.message, type: err.type });
    } else {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  }
});

aiRouter.post('/anthropic', async (req, res) => {
  if (!env.ANTHROPIC_API_KEY) {
    res.status(503).json({ error: 'ANTHROPIC_API_KEY is not configured on this server' });
    return;
  }

  const { model = 'claude-3-5-sonnet-20241022', messages, max_tokens = 1024, system } = req.body as {
    model?: string;
    messages?: unknown[];
    max_tokens?: number;
    system?: string;
  };

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: '"messages" must be a non-empty array' });
    return;
  }

  try {
    const gatewayUrl = `https://gateway.ai.cloudflare.com/v1/${env.CF_ACCOUNT_ID}/${env.CF_AI_GATEWAY_ID}/anthropic/v1/messages`;

    const cfRes = await fetch(gatewayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'cf-aig-authorization': `Bearer ${env.CF_API_TOKEN}`,
        'cf-aig-cache-ttl': '300',
      },
      body: JSON.stringify({ model, messages, max_tokens, system }),
    });

    const body = await cfRes.json();

    if (!cfRes.ok) {
      res.status(cfRes.status).json({ error: 'Anthropic API error', details: body });
      return;
    }

    res.json({
      ...(body as Record<string, unknown>),
      _cf: {
        service: 'AI Gateway (Anthropic provider)',
        gateway: env.CF_AI_GATEWAY_ID,
        note: 'Routed through CF AI Gateway for caching, logging, and rate limiting',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

aiRouter.get('/models', (_req, res) => {
  res.json({
    gatewayUrl: `https://gateway.ai.cloudflare.com/v1/${env.CF_ACCOUNT_ID}/${env.CF_AI_GATEWAY_ID}`,
    unifiedEndpoint: `https://gateway.ai.cloudflare.com/v1/${env.CF_ACCOUNT_ID}/${env.CF_AI_GATEWAY_ID}/compat`,
    providers: {
      openai: {
        configured: !!env.OPENAI_API_KEY,
        models: ['openai/gpt-4o', 'openai/gpt-4o-mini', 'openai/gpt-4-turbo'],
        savingsNote: '~30% token cost savings via AI Gateway response caching',
      },
      anthropic: {
        configured: !!env.ANTHROPIC_API_KEY,
        models: ['anthropic/claude-opus-4-5', 'anthropic/claude-3-5-sonnet-20241022', 'anthropic/claude-3-haiku-20240307'],
        savingsNote: '~30% token cost savings via AI Gateway response caching',
      },
      workersAi: {
        configured: true, 
        models: [
          'workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast',
          'workers-ai/@cf/meta/llama-3.1-8b-instruct-fast',
        ],
        savingsNote: 'Free tier available — no token billing for light usage',
      },
    },
    cacheFeatures: {
      defaultTtl: 300,
      maxTtl: 604800,
      skipCacheHeader: 'cf-aig-skip-cache: true',
      cacheTtlHeader: 'cf-aig-cache-ttl: <seconds>',
    },
  });
});
