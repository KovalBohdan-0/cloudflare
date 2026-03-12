import { cacheTag, cacheLife } from 'next/cache';
import { api } from '@/lib/api';
import type { ImageRecord } from '@/types/api';
import ImageCard from './ImageCard';

interface GalleryGridProps {
  page?: number;
  limit?: number;
}

export default async function GalleryGrid({ page = 1, limit = 20 }: GalleryGridProps) {
  // `use cache` applied to this async function boundary — the output of this
  // component tree is cached on the Workers CDN / CF Cache API.
  'use cache';
  cacheTag('images-list');
  cacheLife('minutes'); // stale-while-revalidate 60 s; expire 5 min

  const cursor = page > 1 ? String((page - 1) * limit) : undefined;
  void cursor;
  let images: ImageRecord[] = [];
  let total = 0;
  try {
    const response = await api.images.list(page, limit);
    images = response.images;
    total = response.pagination.total;
  } catch (err) {
    console.error('[GalleryGrid] API fetch failed — is WORKER_API_URL set in .env.local?', err);
  }

  if (images.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '4rem 0', color: '#888' }}>
        <p>No images uploaded yet.</p>
        <p style={{ marginTop: '0.5rem', fontSize: '0.875rem' }}>
          Be the first — hit <strong>Upload</strong>!
        </p>
      </div>
    );
  }

  return (
    <>
      <p style={{ color: '#888', fontSize: '0.875rem' }}>
        Showing {images.length} of {total} images
      </p>
      <div className="gallery-grid">
        {images.map((image) => (
          <ImageCard key={image.id} image={image} />
        ))}
      </div>
    </>
  );
}
