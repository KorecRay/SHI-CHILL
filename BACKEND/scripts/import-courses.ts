import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseTimeLocation } from '../../FRONTEND/src/domain/timeLocation.ts';
import { courseTables, parseSemester } from '../src/semesters.ts';

const USAGE = 'usage: npm run import-courses -- <semester> <path/to/courses.sql> [--local|--remote]';
const [semesterArg, sourceArg, target = '--local'] = process.argv.slice(2);
const semester = parseSemester(semesterArg);
if (!semester || !sourceArg || !['--local', '--remote'].includes(target)) throw new Error(USAGE);

const COLUMNS = [
  'serial_no', 'course_code', 'dept_code', 'department', 'course_group', 'grade', 'class_name',
  'is_english', 'is_moocs', 'gender_limit', 'course_name', 'course_name_en', 'credit', 'course_type',
  'term_type', 'teacher', 'time_location', 'limit_count', 'enrolled_count', 'authorize_count',
  'restrictions', 'remarks',
] as const;
const ROWS_PER_INSERT = 50;

const source = new DatabaseSync(':memory:');
source.exec(readFileSync(resolve(sourceArg), 'utf8'));
const rows = source.prepare(`SELECT ${COLUMNS.join(', ')} FROM courses ORDER BY serial_no`).all() as Record<string, unknown>[];

const lit = (v: unknown): string => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};

function inserts(table: string, cols: readonly string[], values: unknown[][]): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i += ROWS_PER_INSERT) {
    const chunk = values.slice(i, i + ROWS_PER_INSERT).map((r) => `(${r.map(lit).join(', ')})`);
    out.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES\n${chunk.join(',\n')};`);
  }
  return out;
}

const t = courseTables(semester);
const slotRows = rows.flatMap((r) =>
  parseTimeLocation(String(r.time_location ?? '')).map((s) => [r.serial_no, s.day, s.period, s.location]),
);

const sql = [
  `DROP VIEW IF EXISTS ${t.view};`,
  `DROP TABLE IF EXISTS ${t.slots};`,
  `DROP TABLE IF EXISTS ${t.courses};`,
  `CREATE TABLE ${t.courses} (
  serial_no TEXT PRIMARY KEY, course_code TEXT, dept_code TEXT, department TEXT, course_group TEXT,
  grade TEXT, class_name TEXT, is_english TEXT, is_moocs TEXT, gender_limit TEXT,
  course_name TEXT NOT NULL, course_name_en TEXT, credit REAL, course_type TEXT, term_type TEXT,
  teacher TEXT, time_location TEXT NOT NULL, limit_count INTEGER, enrolled_count INTEGER,
  authorize_count INTEGER, restrictions TEXT, remarks TEXT
);`,
  `CREATE INDEX idx_${t.courses}_department ON ${t.courses}(department, course_code, serial_no);`,
  `CREATE TABLE ${t.slots} (serial_no TEXT NOT NULL, day INTEGER NOT NULL, period TEXT NOT NULL, location TEXT NOT NULL);`,
  `CREATE INDEX idx_${t.slots}_serial ON ${t.slots}(serial_no);`,
  `CREATE INDEX idx_${t.slots}_time ON ${t.slots}(day, period);`,
  `CREATE VIEW ${t.view} AS
SELECT *,
  CASE
    WHEN department = '普通體育' THEN '體育'
    WHEN department = '共同科' THEN '共同'
    WHEN course_type = '通' THEN '通識'
    WHEN course_type = '必' THEN '必修'
    ELSE '選修'
  END AS category
FROM ${t.courses};`,
  ...inserts(t.courses, COLUMNS, rows.map((r) => COLUMNS.map((c) => r[c]))),
  ...inserts(t.slots, ['serial_no', 'day', 'period', 'location'], slotRows),
].join('\n\n');

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(backendDir, '.generated', `${t.courses}.sql`);
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, sql);
console.log(`${semester}: ${rows.length} courses, ${slotRows.length} slots -> ${outFile}`);

execFileSync('npx', ['wrangler', 'd1', 'execute', 'shichill-courses', target, `--file=${outFile}`, '--yes'], {
  cwd: backendDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
