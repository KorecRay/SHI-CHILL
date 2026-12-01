-- Student IDs: nullable until scripts/backfill-student-ids.ts fills existing accounts; unique once set.
ALTER TABLE users ADD COLUMN student_id TEXT;
CREATE UNIQUE INDEX idx_users_student_id ON users(student_id);

-- Admin accounts are separate from students: own table, own sessions, created only by scripts/create-admin.ts.
CREATE TABLE admins (
  id             TEXT PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  password_salt  TEXT NOT NULL,
  password_iter  INTEGER NOT NULL,
  created_at     INTEGER NOT NULL
);

CREATE TABLE admin_sessions (
  token_hash  TEXT PRIMARY KEY,
  admin_id    TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX idx_admin_sessions_admin ON admin_sessions(admin_id);

-- admin_id is not a foreign key: actions done with the ADMIN_TOKEN bearer are logged as 'token'.
CREATE TABLE admin_audit (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id     TEXT NOT NULL,
  action       TEXT NOT NULL,
  detail_json  TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_admin_audit_created ON admin_audit(created_at);
