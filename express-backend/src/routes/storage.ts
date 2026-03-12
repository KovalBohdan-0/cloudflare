import { Router } from 'express';
import {
  S3Client,
  ListObjectsV2Command,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import multer from 'multer';
import type { Readable } from 'node:stream';
import { env } from '../env.js';

const r2 = new S3Client({
  endpoint: `https://${env.CF_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  region: 'auto', 
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function sanitizeKey(raw: string): string {
  return raw
    .replace(/\.\./g, '__')
    .replace(/[<>:"|?*\x00-\x1f]/g, '_')
    .slice(0, 1024);
}

export const storageRouter = Router();

storageRouter.get('/', async (req, res) => {
  const prefix = typeof req.query.prefix === 'string' ? req.query.prefix : undefined;
  const maxKeys = Math.min(1000, Math.max(1, Number(req.query.maxKeys ?? '100')));

  try {
    const result = await r2.send(
      new ListObjectsV2Command({
        Bucket: env.R2_BUCKET_NAME,
        Prefix: prefix,
        MaxKeys: maxKeys,
        ContinuationToken: typeof req.query.cursor === 'string' ? req.query.cursor : undefined,
      }),
    );

    res.json({
      objects: (result.Contents ?? []).map((obj) => ({
        key: obj.Key,
        size: obj.Size,
        lastModified: obj.LastModified,
        etag: obj.ETag,
        publicUrl: env.R2_PUBLIC_URL ? `${env.R2_PUBLIC_URL}/${obj.Key}` : null,
      })),
      truncated: result.IsTruncated ?? false,
      nextCursor: result.NextContinuationToken ?? null,
      _cf: { service: 'R2', egressFee: '$0' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

storageRouter.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file provided (expected multipart field "file")' });
    return;
  }

  const rawKey = req.body.key || req.file.originalname;
  const key = sanitizeKey(rawKey);

  try {
    await r2.send(
      new PutObjectCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: key,
        Body: req.file.buffer,
        ContentType: req.file.mimetype,
        ContentLength: req.file.size,
        CacheControl: req.body.cacheControl ?? 'public, max-age=31536000, immutable',
        ContentDisposition: req.body.contentDisposition,
      }),
    );

    res.status(201).json({
      success: true,
      key,
      size: req.file.size,
      contentType: req.file.mimetype,
      publicUrl: env.R2_PUBLIC_URL ? `${env.R2_PUBLIC_URL}/${key}` : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

storageRouter.get('/:key(*)', async (req, res) => {
  const key = sanitizeKey(req.params.key);

  try {
    const obj = await r2.send(
      new GetObjectCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: key,
        Range: typeof req.headers.range === 'string' ? req.headers.range : undefined,
      }),
    );

    if (!obj.Body) {
      res.status(404).json({ error: 'Object not found' });
      return;
    }

    if (obj.ContentType) res.setHeader('Content-Type', obj.ContentType);
    if (obj.ContentLength) res.setHeader('Content-Length', String(obj.ContentLength));
    if (obj.CacheControl) res.setHeader('Cache-Control', obj.CacheControl);
    if (obj.ETag) res.setHeader('ETag', obj.ETag);
    if (obj.LastModified) res.setHeader('Last-Modified', obj.LastModified.toUTCString());

    const statusCode = obj.$metadata.httpStatusCode === 206 ? 206 : 200;
    if (statusCode === 206 && obj.ContentRange) {
      res.setHeader('Content-Range', obj.ContentRange);
    }

    res.status(statusCode);
    (obj.Body as Readable).pipe(res);
  } catch (err: unknown) {
    const isNotFound = (err as { name?: string }).name === 'NoSuchKey' ||
      (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404;

    if (isNotFound) {
      res.status(404).json({ error: 'Object not found' });
    } else {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  }
});

storageRouter.delete('/:key(*)', async (req, res) => {
  const key = sanitizeKey(req.params.key);

  try {
    await r2.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: key }));
    res.json({ success: true, key });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});

storageRouter.get('/:key(*)/presigned', async (req, res) => {
  const key = sanitizeKey(req.params.key);
  const expiresIn = Math.min(604800, Math.max(60, Number(req.query.expiresIn ?? '3600')));

  try {
    const url = await getSignedUrl(
      r2,
      new GetObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: key }),
      { expiresIn },
    );

    res.json({ url, expiresIn, key });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: message });
  }
});
