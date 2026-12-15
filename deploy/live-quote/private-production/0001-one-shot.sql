-- Apply once to a new, separate Production-private database ONLY.
-- Intentionally shares table names with earlier quote schemas, so attempting
-- this on their already-initialized database fails rather than mingling budgets.
CREATE TABLE live_quote_control (
 id TEXT PRIMARY KEY CHECK (id = 'production-private-once-v1'),
 enabled INTEGER NOT NULL CHECK (enabled IN (0, 1))
);
CREATE TABLE live_quote_budget (
 id TEXT PRIMARY KEY CHECK (id = 'production-private-once-v1'),
 consumed INTEGER NOT NULL CHECK (consumed = 1)
);
INSERT INTO live_quote_control (id, enabled) VALUES ('production-private-once-v1', 0);
