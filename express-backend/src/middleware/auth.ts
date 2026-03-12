import type { Request, Response, NextFunction } from 'express';
import { timingSafeEqual, createHash } from 'node:crypto';
import { env } from '../env.js';

const EXPECTED = createHash('sha256').update(env.API_SECRET).digest();

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization ?? '';

  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = header.slice(7).trim();

  if (!token) {
    res.status(401).json({ error: 'Empty bearer token' });
    return;
  }

  const provided = createHash('sha256').update(token).digest();

  if (!timingSafeEqual(provided, EXPECTED)) {
    res.status(401).json({ error: 'Invalid API key' });
    return;
  }

  next();
}
