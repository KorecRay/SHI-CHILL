import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { Semester } from '../../src/semesters.ts';
import { RATING_OVERRIDES } from './rating-overrides.ts';
import { type CourseInput, parseCourseInput, RATING_AXES, rateCourses, type RatingOverride, ratingsTableDdl } from './ratings.ts';

const ROWS_PER_INSERT = 100;
const TABLE_NAME = 'course_ratings';
const COURSES_TABLE = 'courses';

/** FRONTEND/src/data/sql/courses.sql has no semester column; it is the 115-1 catalog. */
export const SOURCE_SEMESTER: Semester = '115-1';
export const COURSES_SQL = new URL('../../../FRONTEND/src/data/sql/courses.sql', import.meta.url);
export const RATINGS_SQL = new URL('../../../FRONTEND/src/data/sql/course_ratings.sql', import.meta.url);

export function loadCoursesFromSql(sqlPath: URL): CourseInput[] {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(sqlPath, 'utf8'));
  return db
    .prepare(`SELECT serial_no, department, course_type, course_name, limit_count, enrolled_count FROM ${COURSES_TABLE} ORDER BY rowid`)
    .all()
    .map((r) => parseCourseInput(r as Record<string, unknown>));
}

export function buildRatingsSql(
  courses: readonly CourseInput[],
  overrides: Readonly<Record<string, RatingOverride>> = {},
): string {
  const ratings = rateCourses(courses, overrides);
  const values = courses.map((course, i) => {
    const scores = RATING_AXES.map((axis) => ratings[i]![axis].toFixed(1)).join(', ');
    return `  ('${course.serial_no.replace(/'/g, "''")}', ${scores})`;
  });

  const insertStatements: string[] = [];
  for (let i = 0; i < values.length; i += ROWS_PER_INSERT) {
    insertStatements.push(
      `INSERT OR REPLACE INTO ${TABLE_NAME} (\n  serial_no, ${RATING_AXES.join(', ')}\n) VALUES\n${values.slice(i, i + ROWS_PER_INSERT).join(',\n')};`,
    );
  }

  return (
    [
      `DROP TABLE IF EXISTS ${TABLE_NAME};`,
      ratingsTableDdl(TABLE_NAME, COURSES_TABLE),
      `-- Course Ratings Seed Data (${courses.length} rows)`,
      ...insertStatements,
    ].join('\n\n') + '\n'
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const courses = loadCoursesFromSql(COURSES_SQL);
  writeFileSync(RATINGS_SQL, buildRatingsSql(courses, RATING_OVERRIDES[SOURCE_SEMESTER]), 'utf8');
  console.log(`Generated ${courses.length} course ratings -> ${fileURLToPath(RATINGS_SQL)}`);
}
