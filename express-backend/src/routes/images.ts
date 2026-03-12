import { Router } from 'express';
import multer from 'multer';
import { env } from '../env.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml', 'image/heic']);
    cb(null, allowed.has(file.mimetype));
  },
});

const CF_IMAGES_BASE = `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/images`;

function deliveryUrl(imageId: string, variant = 'public'): string {
  if (!env.CF_IMAGES_ACCOUNT_HASH) return '(set CF_IMAGES_ACCOUNT_HASH in .env)';
  return `https://imagedelivery.net/${env.CF_IMAGES_ACCOUNT_HASH}/${imageId}/${variant}`;
}

function cfHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${env.CF_API_TOKEN}`,
  };
}

export const imagesRouter = Router();

imagesRouter.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file provided (expected multipart field "file")' });
    return;
  }

  const formData = new FormData();
  formData.append(
    'file',
    new Blob([req.file.buffer], { type: req.file.mimetype }),
    req.file.originalname,
  );

  if (req.body.id) formData.append('id', String(req.body.id).slice(0, 32));
  if (req.body.requireSignedURLs) formData.append('requireSignedURLs', String(req.body.requireSignedURLs));
  if (req.body.metadata) {
    try {
      JSON.parse(req.body.metadata);
      formData.append('metadata', req.body.metadata);
    } catch {
      res.status(400).json({ error: 'metadata must be a valid JSON string' });
      return;
    }
  }

  try {
    const cfRes = await fetch(`${CF_IMAGES_BASE}/v1`, {
      method: 'POST',
      headers: cfHeaders(),
      body: formData,
    });

    const body = await cfRes.json() as { success: boolean; result?: CfImageResult; errors?: unknown[] };

    if (!cfRes.ok || !body.success) {
      res.status(cfRes.status).json({ error: 'Cloudflare Images upload failed', details: body.errors });
      return;
    }

    const img = body.result!;
    res.status(201).json({
      success: true,
      id: img.id,
      filename: img.filename,
      uploaded: img.uploaded,
      requireSignedURLs: img.requireSignedURLs,
      variants: img.variants,
      deliveryUrls: {
        public: deliveryUrl(img.id, 'public'),
        thumbnail: deliveryUrl(img.id, 'thumbnail'),
      },
      _cf: {
        service: 'Cloudflare Images',
        note: 'Image is served from Cloudflare CDN — not from this server',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

imagesRouter.get('/', async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? '1'));
  const perPage = Math.min(100, Math.max(1, Number(req.query.perPage ?? '50')));

  try {
    const cfRes = await fetch(
      `${CF_IMAGES_BASE}/v2?page=${page}&per_page=${perPage}`,
      { headers: cfHeaders() },
    );

    const body = await cfRes.json() as { success: boolean; result?: { images: CfImageResult[]; total_count?: number }; errors?: unknown[] };

    if (!cfRes.ok || !body.success) {
      res.status(cfRes.status).json({ error: 'Failed to list images', details: body.errors });
      return;
    }

    const images = (body.result?.images ?? []).map((img) => ({
      ...img,
      deliveryUrl: deliveryUrl(img.id, 'public'),
    }));

    res.json({
      images,
      pagination: { page, perPage, total: body.result?.total_count ?? images.length },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

imagesRouter.get('/:id', async (req, res) => {
  const { id } = req.params;

  if (!/^[\w-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid image ID' });
    return;
  }

  try {
    const cfRes = await fetch(`${CF_IMAGES_BASE}/v1/${id}`, { headers: cfHeaders() });
    const body = await cfRes.json() as { success: boolean; result?: CfImageResult; errors?: unknown[] };

    if (!cfRes.ok || !body.success) {
      res.status(cfRes.status).json({ error: 'Image not found', details: body.errors });
      return;
    }

    const img = body.result!;
    res.json({
      ...img,
      deliveryUrls: {
        public: deliveryUrl(img.id, 'public'),
        thumbnail: deliveryUrl(img.id, 'thumbnail'),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

imagesRouter.delete('/:id', async (req, res) => {
  const { id } = req.params;

  if (!/^[\w-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid image ID' });
    return;
  }

  try {
    const cfRes = await fetch(`${CF_IMAGES_BASE}/v1/${id}`, {
      method: 'DELETE',
      headers: cfHeaders(),
    });

    const body = await cfRes.json() as { success: boolean; errors?: unknown[] };

    if (!cfRes.ok || !body.success) {
      res.status(cfRes.status).json({ error: 'Failed to delete image', details: body.errors });
      return;
    }

    res.json({ success: true, id });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

interface CfImageResult {
  id: string;
  filename: string;
  uploaded: string;
  requireSignedURLs: boolean;
  variants: string[];
  metadata?: Record<string, string>;
}
