import { Suspense } from 'react';
import GalleryGrid from '@/components/GalleryGrid';

interface HomePageProps {
  searchParams: Promise<{ page?: string }>;
}

export default function HomePage({ searchParams }: HomePageProps) {
  return (
    <main className="container">
      <h1 style={{ fontSize: '1.75rem', fontWeight: 700, marginBottom: '0.5rem' }}>
        Image Gallery
      </h1>
      <p style={{ color: '#888', marginBottom: '1.5rem', fontSize: '0.875rem' }}>
        Images stored in Cloudflare R2, metadata in D1, views counted by a Durable Object.
      </p>
      <Suspense fallback={<GalleryGridSkeleton />}>
        <GalleryContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function GalleryContent({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  const currentPage = Math.max(1, Number(page ?? 1));
  return <GalleryGrid page={currentPage} limit={20} />;
}

function GalleryGridSkeleton() {
  return (
    <div className="gallery-grid">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="image-card"
          style={{ height: 280, background: '#1a1a1a', animation: 'pulse 1.5s infinite' }}
        />
      ))}
    </div>
  );
}
