-- Keep only routing information. No message content, usernames or media.
CREATE TABLE IF NOT EXISTS feedback_tickets (
  id TEXT PRIMARY KEY,
  sender INTEGER NOT NULL,
  source INTEGER NOT NULL,
  category TEXT NOT NULL,
  locale TEXT NOT NULL,
  created INTEGER NOT NULL,
  target INTEGER,
  state TEXT NOT NULL,
  notified INTEGER NOT NULL DEFAULT 0,
  UNIQUE(sender,source)
);
CREATE INDEX IF NOT EXISTS feedback_created ON feedback_tickets(created);
