CREATE TABLE IF NOT EXISTS account_users (
  id TEXT PRIMARY KEY,
  google_subject TEXT NOT NULL UNIQUE,
  username TEXT COLLATE NOCASE UNIQUE,
  last_username TEXT,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  activity TEXT NOT NULL DEFAULT 'home'
);

CREATE TABLE IF NOT EXISTS account_sessions (
  digest TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS account_sessions_user ON account_sessions(user_id);
CREATE INDEX IF NOT EXISTS account_sessions_expiry ON account_sessions(expires);

CREATE TABLE IF NOT EXISTS account_challenges (
  digest TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  csrf TEXT NOT NULL,
  origin TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS account_challenges_expiry ON account_challenges(expires);

CREATE TABLE IF NOT EXISTS account_progress (
  user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS account_preferences (
  user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  revision INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS account_avatars (
  user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,
  data_url TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS account_owner_google (
  subject TEXT PRIMARY KEY,
  owner_digest TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS account_rate_limits (
  bucket TEXT PRIMARY KEY,
  window_end INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS account_projects (
  user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS account_project_versions (
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, revision)
);

CREATE TABLE IF NOT EXISTS account_email_codes (
  digest TEXT PRIMARY KEY,
  email_digest TEXT NOT NULL,
  code_digest TEXT NOT NULL,
  csrf TEXT NOT NULL,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  delivered INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS account_email_limits (
  subject TEXT PRIMARY KEY,
  next_send INTEGER NOT NULL,
  window_start INTEGER NOT NULL,
  window_count INTEGER NOT NULL,
  day_start INTEGER NOT NULL,
  day_count INTEGER NOT NULL
);
