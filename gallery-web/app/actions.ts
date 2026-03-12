'use server';

import { updateTag } from 'next/cache';
import { api } from '@/lib/api';

export interface UploadState {
  error?: string;
  success?: boolean;
  id?: number;
  fileName?: string;
}

export async function uploadImageAction(
  _prevState: UploadState,
  formData: FormData,
): Promise<UploadState> {
  const file = formData.get('image');

  if (!file || !(file instanceof File)) {
    return { error: 'Please select an image file.' };
  }
  if (file.size === 0) {
    return { error: 'The selected file is empty.' };
  }
  if (!file.type.startsWith('image/')) {
    return { error: 'Only image files are supported.' };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { error: 'File is too large. Maximum size is 10 MB.' };
  }

  try {
    const result = await api.images.upload(file, file.name);

    // updateTag purges `use cache` entries tagged 'images-list' before this
    updateTag('images-list');

    return { success: true, id: result.id, fileName: result.fileName };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Upload failed. Please try again.';
    return { error: message };
  }
}

export interface DeleteState {
  error?: string;
  success?: boolean;
}

export async function deleteImageAction(id: number): Promise<DeleteState> {
  try {
    await api.images.delete(id);
    // Invalidate both the list cache and this image's individual cache entry.
    updateTag('images-list');
    updateTag(`image-${id}`);
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Delete failed.';
    return { error: message };
  }
}
