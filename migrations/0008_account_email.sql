ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0 CHECK(email_verified IN (0,1));
CREATE TABLE account_email_tokens(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT UNIQUE NOT NULL, old_email TEXT NOT NULL, new_email TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TRIGGER invalidate_email_tokens AFTER UPDATE OF email,active ON users WHEN OLD.email<>NEW.email OR NEW.active=0 BEGIN DELETE FROM account_email_tokens WHERE user_id=NEW.id; END;
