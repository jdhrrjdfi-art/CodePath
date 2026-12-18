CREATE TABLE IF NOT EXISTS account_identities (
  subject TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS account_identities_user ON account_identities(user_id);
CREATE TABLE IF NOT EXISTS account_link_challenges (
  digest TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  session_digest TEXT NOT NULL,
  expires INTEGER NOT NULL
);
