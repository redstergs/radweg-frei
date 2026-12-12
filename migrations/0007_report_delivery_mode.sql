CREATE TABLE IF NOT EXISTS report_delivery_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  mode TEXT NOT NULL CHECK(mode IN ('test','production','disabled')),
  updated INTEGER NOT NULL,
  updated_by TEXT
);
