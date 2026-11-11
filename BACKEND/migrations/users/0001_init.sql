CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  password_salt  TEXT NOT NULL,
  password_iter  INTEGER NOT NULL,
  name           TEXT NOT NULL,
  major_dept     TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
