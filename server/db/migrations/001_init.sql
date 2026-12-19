-- 001: accounts, sessions, POI photos.
-- Times are ISO-8601 UTC strings; ids are random UUIDs.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,          -- HMAC-SHA256(secret, token); the token itself only lives in the cookie
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE poi_photos (
  id TEXT PRIMARY KEY,
  poi_key TEXT NOT NULL,                 -- canonical POI key, see docs/feature-poi-photo-memories.md §2.1
  region_id TEXT,                        -- grouping only, never part of the association
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,             -- full image (≤ 2048 px WebP, metadata stripped)
  thumb_storage_key TEXT NOT NULL,       -- thumbnail (≤ 480 px WebP)
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,                -- full + thumbnail bytes, counted against the quota
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
  description TEXT NOT NULL DEFAULT '',
  captured_on TEXT,                      -- YYYY-MM-DD entered by the user; EXIF is never read
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1     -- bumped on every change; part of image URLs and ETags
);
CREATE INDEX poi_photos_public ON poi_photos(poi_key, visibility, created_at DESC, id DESC);
CREATE INDEX poi_photos_owner ON poi_photos(user_id, created_at DESC, id DESC);

-- Upload attempts that stored a photo; deleting the photo does not refund the hourly rate.
CREATE TABLE photo_upload_log (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX photo_upload_log_user ON photo_upload_log(user_id, created_at);

-- Storage objects whose deletion failed; retried by the orphan sweeper.
CREATE TABLE storage_orphans (
  storage_key TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

-- Old POI key -> current POI key, for OSM element replacements or region renames.
CREATE TABLE poi_key_aliases (
  old_key TEXT PRIMARY KEY,
  new_key TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
