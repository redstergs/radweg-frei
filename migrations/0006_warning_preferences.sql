CREATE TABLE IF NOT EXISTS report_warning_preferences (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, dismissed INTEGER NOT NULL CHECK(dismissed IN (0,1)));
