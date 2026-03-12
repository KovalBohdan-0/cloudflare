import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { cacheTag, cacheLife } from 'next/cache';
import { api } from '@/lib/api';
import ViewCounter from '@/components/ViewCounter';

interface ImagePageProps {
  params: Promise<{ id: string }>;
}

async function ImageDetail({ id }: { id: string }) {
  'use cache';
  cacheTag(`image-${id}`, 'images-detail');
  cacheLife('hours'); // metadata rarely changes; stay cached up to 1 hour

  const imageId = parseInt(id, 10);
  const image = await api.images.get(imageId);
  if (!image) notFound();

  const workerUrl = process.env.NEXT_PUBLIC_WORKER_URL ?? '';

  return (
    <div>
      {/* Stream R2 object directly from the Worker — no buffering in Next.js */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`${workerUrl}/api/images/${id}/raw`}
        alt={image.description ?? image.file_name}
        style={{ maxWidth: '100%', borderRadius: 8, display: 'block' }}
      />
      <div style={{ marginTop: '1.5rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>{image.file_name}</h2>
        {image.description && <p style={{ color: '#aaa', marginTop: '0.5rem' }}>{image.description}</p>}
        <p style={{ color: '#666', marginTop: '0.5rem', fontSize: '0.875rem' }}>
          {image.content_type} · {(image.size_bytes / 1024).toFixed(1)} KB ·{' '}
          Uploaded {new Date(image.upload_date).toLocaleString('en-US', {
            year: 'numeric', month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit',
          })}
        </p>
        {/* Durable Object view count — NOT cached, always live */}
        <Suspense fallback={<p className="view-counter">Loading views…</p>}>
          <LiveViewCount id={id} />
        </Suspense>
      </div>
    </div>
  );
}

async function LiveViewCount({ id }: { id: string }) {
  const imageId = parseInt(id, 10);
  const { viewCount: count } = await api.images.views(imageId);
  return <ViewCounter count={count} />;
}

export default async function ImagePage({ params }: ImagePageProps) {
  const { id } = await params;

  return (
    <main className="container" style={{ maxWidth: 800 }}>
      <a href="/" style={{ color: '#f97316', textDecoration: 'none', fontSize: '0.875rem' }}>
        ← Back to gallery
      </a>
      <div style={{ marginTop: '1.5rem' }}>
        <Suspense fallback={<div style={{ height: 400, background: '#1a1a1a', borderRadius: 8 }} />}>
          <ImageDetail id={id} />
        </Suspense>
      </div>
    </main>
  );
}
