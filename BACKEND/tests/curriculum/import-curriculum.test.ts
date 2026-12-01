/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { buildCurriculumSql, COURSES_SQL, CURRICULUM_SQL, unmatchedMaps } from '../../scripts/import-curriculum.ts';

const built = buildCurriculumSql(readFileSync(CURRICULUM_SQL, 'utf8'));
const imported = new DatabaseSync(':memory:');
imported.exec('PRAGMA foreign_keys = ON;');
imported.exec(built.sql);
// node:sqlite rows have a null prototype; copy them so deepStrictEqual compares values only.
const one = (sql: string, ...params: string[]) => ({ ...imported.prepare(sql).get(...params) });

describe('import-curriculum', () => {
  it('imports year 115 only: 37 maps and 5456 courses', () => {
    assert.deepEqual(one('SELECT COUNT(*) AS n FROM curriculum_maps'), { n: 37 });
    assert.deepEqual(one('SELECT COUNT(*) AS n FROM curriculum_courses'), { n: 5456 });
    assert.deepEqual(one('SELECT GROUP_CONCAT(DISTINCT year) AS years FROM curriculum_maps'), { years: '115' });
    assert.deepEqual(one('SELECT GROUP_CONCAT(DISTINCT year) AS years FROM curriculum_courses'), { years: '115' });
    assert.deepEqual(one('SELECT COUNT(*) AS n FROM curriculum_courses c LEFT JOIN curriculum_maps m ON m.id = c.map_id WHERE m.id IS NULL'), { n: 0 });
  });

  it('資工 SU47 has 32 / 15 / 54 / 27 / 128 credits', () => {
    assert.deepEqual(
      one(
        `SELECT common_required_credits AS common, dept_required_credits AS required, dept_elective_credits AS elective,
                free_elective_credits AS free, total_min_credits AS total
         FROM curriculum_maps WHERE dept_code = ? AND year = '115'`,
        'SU47',
      ),
      { common: 32, required: 15, elective: 54, free: 27, total: 128 },
    );
  });

  it('keeps the indexes the API looks maps and courses up by', () => {
    const names = (imported.prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`).all() as { name: string }[]).map((r) => r.name);
    for (const idx of ['idx_cmap_dept_year', 'idx_cc_map']) assert.ok(names.includes(idx), `${idx} exists`);
  });

  it('every statement fits under the D1 100 KB limit', () => {
    const biggest = Math.max(...built.sql.split(/;\n/).map((s) => Buffer.byteLength(s)));
    assert.ok(biggest < 100_000, `largest statement is ${biggest} bytes`);
  });

  it('every 115 map has a matching department in courses.sql', () => {
    assert.deepEqual(unmatchedMaps(built.maps, readFileSync(COURSES_SQL, 'utf8')), []);
    assert.deepEqual(
      unmatchedMaps([{ dept_code: 'NOPE', dept_name: '不存在系' }], readFileSync(COURSES_SQL, 'utf8')),
      [{ deptCode: 'NOPE', deptName: '不存在系' }],
      'an unknown dept_code is reported',
    );
  });
});
