import type {
  ImageListResponse,
  ImageRecord,
  UploadResponse,
  ViewCountResponse,
} from '@/types/api';

class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function workerBase(): string {
  return process.env.WORKER_API_URL ?? 'http://localhost:8787';
}

function authHeaders(): HeadersInit {
  const key = process.env.WORKER_API_KEY ?? '';
  return { Authorization: `Bearer ${key}` };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${workerBase()}${path}`, {
    ...init,
    headers: { ...authHeaders(), ...init?.headers },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
    throw new ApiError(res.status, body.error ?? res.statusText);
  }

  return res.json() as Promise<T>;
}

export const api = {
  images: {
    list: (page = 1, limit = 20) =>
      apiFetch<ImageListResponse>(`/api/images?page=${page}&limit=${limit}`),

    get: (id: number) =>
      apiFetch<ImageRecord>(`/api/images/${id}`),

    views: (id: number) =>
      apiFetch<ViewCountResponse>(`/api/images/${id}/views`),

    upload: async (file: Blob, fileName: string): Promise<UploadResponse> => {
      const key = process.env.WORKER_API_KEY ?? '';
      const res = await fetch(`${workerBase()}/api/images/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': file.type,
          'Content-Length': String(file.size),
          'X-File-Name': encodeURIComponent(fileName),
        },
        body: file,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
        throw new ApiError(res.status, body.error ?? res.statusText);
      }

      return res.json() as Promise<UploadResponse>;
    },

    delete: (id: number) =>
      apiFetch<void>(`/api/images/${id}`, { method: 'DELETE' }),
  },
};
