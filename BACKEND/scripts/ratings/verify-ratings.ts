import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { buildRatingsSql, COURSES_SQL, loadCoursesFromSql, RATINGS_SQL, SOURCE_SEMESTER } from './generate-ratings.ts';
import { RATING_OVERRIDES } from './rating-overrides.ts';
import { type CourseCategory, categorizeCourse, isValidScore, RATING_AXES, type Rating, rateCourses } from './ratings.ts';

const overrides = RATING_OVERRIDES[SOURCE_SEMESTER] ?? {};
const ratingsSql = readFileSync(RATINGS_SQL, 'utf8');
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON;');
db.exec(readFileSync(COURSES_SQL, 'utf8'));
db.exec(ratingsSql);

const courses = loadCoursesFromSql(COURSES_SQL);
const onDisk = new Map(
  db
    .prepare(`SELECT serial_no, ${RATING_AXES.join(', ')} FROM course_ratings`)
    .all()
    .map((r) => [String(r.serial_no), Object.fromEntries(RATING_AXES.map((a) => [a, r[a]])) as Rating]),
);
assert.equal(onDisk.size, courses.length, 'one rating per course');

for (const [serial, rating] of onDisk) {
  for (const axis of RATING_AXES) {
    assert.ok(isValidScore(rating[axis]), `${serial}.${axis} = ${rating[axis]} is 1.0–5.0 with one decimal`);
  }
}

const sums = new Map<CourseCategory, { total: number; n: number }>();
for (const course of courses) {
  const rating = onDisk.get(course.serial_no);
  assert.ok(rating, `course ${course.serial_no} has a rating`);
  const category = categorizeCourse(course);
  const s = sums.get(category) ?? { total: 0, n: 0 };
  sums.set(category, { total: s.total + rating.difficulty, n: s.n + 1 });
}
const avgDifficulty = (c: CourseCategory): number => {
  const s = sums.get(c);
  assert.ok(s, `category ${c} present`);
  return s.total / s.n;
};
for (const [harder, easier] of [['必修', '選修'], ['選修', '通識'], ['通識', '體育']] as const) {
  assert.ok(avgDifficulty(harder) < avgDifficulty(easier), `avg difficulty score ${harder} < ${easier} (5 = easiest)`);
}

assert.ok(Object.keys(overrides).length > 0, `${SOURCE_SEMESTER} has overrides to check`);
for (const [serial, override] of Object.entries(overrides)) {
  for (const axis of RATING_AXES) {
    const expected = override[axis];
    if (expected !== undefined) assert.equal(onDisk.get(serial)?.[axis], expected, `override ${serial}.${axis} applied`);
  }
}

const [first] = courses;
assert.ok(first, 'courses.sql has courses');
assert.throws(() => rateCourses(courses, { 'NO-SUCH-SERIAL': { difficulty: 3.0 } }), /Unknown serial_no/);
for (const bad of [5.1, 0.9, 3.15, Number.NaN]) {
  assert.throws(
    () => rateCourses(courses, { [first.serial_no]: { difficulty: bad } }),
    /Invalid override score/,
    `rejects override score ${bad}`,
  );
}

assert.equal(buildRatingsSql(courses, overrides), ratingsSql, 'course_ratings.sql matches the generator; run npm run ratings:gen');

console.log('ALL VERIFICATION CHECKS PASSED');
