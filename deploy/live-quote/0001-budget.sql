-- Apply to separate Cloudflare D1 preview and production databases before binding.
-- Only counts per environment; no IP, wallet, user identifier, quote or credential.
CREATE TABLE IF NOT EXISTS live_quote_budget (
    id TEXT PRIMARY KEY NOT NULL,
    day TEXT NOT NULL,
    minute TEXT NOT NULL,
    day_hits INTEGER NOT NULL CHECK (day_hits > 0),
    minute_hits INTEGER NOT NULL CHECK (minute_hits > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS live_quote_control (
    id TEXT PRIMARY KEY NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
) STRICT;
-- Never set either row on from a migration. Operators enable after preview authentication and readback.
INSERT OR IGNORE INTO live_quote_control (id, enabled)
VALUES ('preview-once-v1', 0), ('public-v1', 0);
