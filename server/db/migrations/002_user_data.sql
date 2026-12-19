-- 002: per-account traveller data (exploration record and profile).
-- Guests keep their record in the browser tab only (sessionStorage); these
-- tables hold the record of signed-in users so it follows the account.

CREATE TABLE user_travel_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,              -- the client's SaunterState document; the server never interprets it
  revision INTEGER NOT NULL,             -- optimistic concurrency: a write must name the revision it was based on
  updated_at TEXT NOT NULL
);

CREATE TABLE user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  traveler_name TEXT NOT NULL DEFAULT '',  -- 旅人名稱 shown on the avatar and boarding pass; empty = account display name
  avatar_storage_key TEXT,                 -- 256×256 WebP, metadata stripped; only its owner can read it
  avatar_version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
