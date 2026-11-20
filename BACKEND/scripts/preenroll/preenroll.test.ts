import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { buildPreenrollSql, COURSES_SQL, loadPreenrollInputs, PREENROLL_SQL } from './generate-preenroll.ts';
import { preEnroll, type PreenrollInput, RELEASE_CHANCE, RELEASE_MAX, RELEASE_MIN } from './preenroll.ts';

const course = (serial_no: string, limit_count: number, authorize_count: number, enrolled_count: number): PreenrollInput => ({
  serial_no,
  limit_count,
  authorize_count,
  enrolled_count,
});

describe('preEnroll', () => {
  it('limit 50 / authorize 5 / enrolled 55: either 40–45 (released) or 50, about 70% released', () => {
    const results = Array.from({ length: 2000 }, (_, i) => preEnroll(course(`S${String(i).padStart(4, '0')}`, 50, 5, 55)));
    for (const r of results) assert.ok(r === 50 || (r >= 40 && r <= 45), `unexpected ${r}`);
    const released = results.filter((r) => r < 50);
    assert.ok(Math.abs(released.length / results.length - RELEASE_CHANCE) < 0.03, `released ${released.length}/2000`);
    assert.deepEqual(new Set(released), new Set([40, 41, 42, 43, 44, 45]), 'every release size 5..10 shows up');
  });

  it('a course that is not full keeps enrolled − authorize', () => {
    assert.equal(preEnroll(course('A', 50, 5, 30)), 25);
    assert.equal(preEnroll(course('B', 50, 5, 54)), 49, 'one short of full is not full');
    assert.equal(preEnroll(course('C', 50, 10, 3)), 0, 'never below 0');
  });

  it('limit <= 0 gives 0', () => {
    assert.equal(preEnroll(course('Z', 0, 0, 12)), 0);
    assert.equal(preEnroll(course('N', -1, 0, 12)), 0);
  });

  it('a release never goes below 0, even when the limit is smaller than the release', () => {
    const tiny = Array.from({ length: 200 }, (_, i) => preEnroll(course(`T${i}`, 3, 0, 3)));
    assert.ok(tiny.every((r) => r === 0 || r === 3), 'limit 3: released to 0 or kept full');
  });

  it('is deterministic, and course_preenroll.sql matches the generator', () => {
    const courses = loadPreenrollInputs(COURSES_SQL);
    assert.equal(buildPreenrollSql(courses), buildPreenrollSql(courses));
    assert.equal(buildPreenrollSql(courses), readFileSync(PREENROLL_SQL, 'utf8'), 'run npm run preenroll:gen');
  });

  it('on the real catalog: always within 0..limit, and about 70% of full courses release seats', () => {
    const courses = loadPreenrollInputs(COURSES_SQL);
    let full = 0;
    let released = 0;
    for (const c of courses) {
      const p = preEnroll(c);
      assert.ok(p >= 0 && p <= Math.max(0, c.limit_count), `${c.serial_no}: ${p} within 0..${c.limit_count}`);
      if (c.limit_count > 0 && c.enrolled_count - c.authorize_count >= c.limit_count) {
        full += 1;
        if (p < c.limit_count) {
          released += 1;
          const freed = c.limit_count - p;
          assert.ok(freed <= RELEASE_MAX && (freed >= RELEASE_MIN || p === 0), `${c.serial_no} freed ${freed}`);
        }
      }
    }
    assert.ok(full > 0, 'catalog has full courses');
    assert.ok(Math.abs(released / full - RELEASE_CHANCE) < 0.08, `released ${released}/${full}`);
  });
});
