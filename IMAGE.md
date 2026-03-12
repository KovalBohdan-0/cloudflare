Image handling and guidelines

- Allowed formats: JPEG, PNG, WebP, AVIF (prefer WebP/AVIF for smaller sizes).
- Max upload size (recommended): 10 MB. Reject larger uploads at the API level.
- Serve images from R2 with proper `Content-Type` and `Cache-Control` headers:
  - `Cache-Control: public, max-age=31536000, immutable` for versioned assets
- Use streaming from R2 to avoid buffering large files into memory.
- Validate images on upload: check MIME type, dimensions (if required), and scan for malware if necessary.
- Generate responsive variants (e.g., 320/640/1280 widths) and store with predictable keys.
- Use Durable Object counters for view counts instead of KV to ensure consistency.

Example response headers for R2-served object:

Content-Type: image/webp
Cache-Control: public, max-age=31536000, immutable

