-- One row per lottery entry once the semester is drawn; deleting a semester's rows undoes the draw.
CREATE TABLE lottery_results (
  semester  TEXT NOT NULL,
  course_id TEXT NOT NULL,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  won       INTEGER NOT NULL CHECK (won IN (0, 1)),
  draw_id   TEXT NOT NULL,
  drawn_at  INTEGER NOT NULL,
  PRIMARY KEY (semester, course_id, user_id)
);
CREATE INDEX idx_lottery_results_user ON lottery_results(semester, user_id);
