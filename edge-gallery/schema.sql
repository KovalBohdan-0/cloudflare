-- Edge Gallery — D1 (SQLite) Schema
-- ──────────────────────────────────────────────────────────────────────────────
-- Apply with:
--   npx wrangler d1 execute gallary-db --file=./schema.sql            (remote)
--   npx wrangler d1 execute gallary-db --file=./schema.sql --local    (local dev)
-- ──────────────────────────────────────────────────────────────────────────────

-- BEST PRACTICE: Use `IF NOT EXISTS` so the script is idempotent — safe to
-- run multiple times without dropping existing data.

CREATE TABLE IF NOT EXISTS images (
  id           INTEGER  PRIMARY KEY AUTOINCREMENT,
  file_name    TEXT     NOT NULL UNIQUE,         -- R2 object key (sanitised)
  content_type TEXT     NOT NULL DEFAULT 'image/jpeg',
  size_bytes   INTEGER  NOT NULL DEFAULT 0,
  upload_date  TEXT     NOT NULL DEFAULT (datetime('now')),
  description  TEXT                              -- optional AI-generated caption
);

-- Index for the default ORDER BY upload_date DESC query — must come after CREATE TABLE.
CREATE INDEX IF NOT EXISTS idx_images_date ON images (upload_date DESC);

-- ── Analytics (optional) ──────────────────────────────────────────────────────
-- Background queue consumer writes events here asynchronously.
-- BEST PRACTICE: Separate hot-path tables (images) from analytics tables so
-- heavy analytics writes never contend with the main CRUD queries.

CREATE TABLE IF NOT EXISTS analytics (
  id         INTEGER  PRIMARY KEY AUTOINCREMENT,
  event_type TEXT     NOT NULL,   -- 'view' | 'upload' | 'delete'
  image_id   TEXT,                -- images.id (loose FK — intentional for analytics)
  ip_hash    TEXT,                -- SHA-256 of IP (GDPR-safe)
  created_at TEXT     NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_analytics_date     ON analytics (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_image_id ON analytics (image_id);
