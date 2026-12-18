CREATE TABLE IF NOT EXISTS account_ai_entitlements (
  user_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK(tier IN ('free','pro')),
  FOREIGN KEY(user_id) REFERENCES account_users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS account_ai_usage (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  reserved_units INTEGER NOT NULL,
  charged_units INTEGER NOT NULL,
  settled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS account_ai_usage_subject_time ON account_ai_usage(subject,created_at);
