'use client';

import { useOptimistic, useTransition } from 'react';
import Link from 'next/link';
import type { ImageRecord } from '@/types/api';
import { deleteImageAction } from '@/app/actions';

interface ImageCardProps {
  image: ImageRecord;
}

export default function ImageCard({ image }: ImageCardProps) {
  const [isPending, startTransition] = useTransition();
  const [optimisticDeleted, setOptimisticDeleted] = useOptimistic(false);

  if (optimisticDeleted) return null; // disappears immediately on delete click

  const handleDelete = () => {
    startTransition(async () => {
      setOptimisticDeleted(true);
      try {
        const result = await deleteImageAction(image.id);
        if (result?.error) {
          setOptimisticDeleted(false);
          console.error('[ImageCard] delete failed:', result.error);
          alert(result.error);
        }
      } catch (err) {
        setOptimisticDeleted(false);
        console.error('[ImageCard] delete threw:', err);
        alert('Delete failed. See console for details.');
      }
    });
  };

  const imgSrc = `${process.env.NEXT_PUBLIC_WORKER_URL}/api/images/${image.id}/raw`;

  return (
    <div className="image-card">
      <Link href={`/gallery/${image.id}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imgSrc}
          alt={image.description ?? image.file_name}
          loading="lazy"
        />
      </Link>
      <div className="image-card-body">
        <p className="image-card-title">{image.file_name}</p>
        {image.description && (
          <p className="image-card-meta">{image.description}</p>
        )}
        <p className="image-card-meta">
          {(image.size_bytes / 1024).toFixed(1)} KB ·{' '}
          {new Date(image.upload_date).toLocaleDateString('en-US', {
            year: 'numeric', month: 'short', day: 'numeric',
          })}
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
          <Link href={`/gallery/${image.id}`} className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
            View
          </Link>
          <button
            type="button"
            onClick={handleDelete}
            disabled={isPending}
            className="btn btn-danger"
          >
            {isPending ? '…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}
