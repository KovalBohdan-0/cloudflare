// types/api.ts — Shared types for the edge-gallery Worker API responses.
// Keep this in sync with src/types.ts in the edge-gallery worker.

export interface ImageRecord {
  id: number;
  file_name: string;
  content_type: string;
  size_bytes: number;
  upload_date: string;
  description: string | null;
  rawUrl: string;
}

export interface ImageListResponse {
  images: ImageRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface UploadResponse {
  success: boolean;
  id: number;
  fileName: string;
  uploadDate: string;
}

export interface ViewCountResponse {
  imageId: string;
  viewCount: number;
}
