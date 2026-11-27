-- Staging table for simulated undergraduate accounts before promoting to users + DOs.
-- Minimal indexes to conserve D1 Free Tier row-write quota (100k/day).
CREATE TABLE sim_accounts (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  password_salt  TEXT NOT NULL,
  password_iter  INTEGER NOT NULL,
  name           TEXT NOT NULL,
  major_dept     TEXT NOT NULL,
  student_id     TEXT NOT NULL UNIQUE,
  grade          INTEGER NOT NULL CHECK (grade BETWEEN 1 AND 4),
  schedule_json  TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  promoted_at    INTEGER
);
