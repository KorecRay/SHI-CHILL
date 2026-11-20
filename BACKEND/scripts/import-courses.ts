import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseTimeLocation } from '../../FRONTEND/src/domain/timeLocation.ts';
import { resolveLocation } from '../../FRONTEND/src/domain/campusGis.ts';
import { courseTables, parseSemester } from '../src/semesters.ts';
import { preenrollTableDdl } from './preenroll/preenroll.ts';
import { RATING_AXES, ratingsTableDdl } from './ratings/ratings.ts';

const USAGE =
  'usage: npm run import-courses -- <semester> <path/to/courses.sql> <path/to/course_ratings.sql> <path/to/course_preenroll.sql> [--local|--remote]';
const [semesterArg, sourceArg, ratingsArg, preenrollArg, target = '--local'] = process.argv.slice(2);
const semester = parseSemester(semesterArg);
if (!semester || !sourceArg || !ratingsArg || !preenrollArg || !['--local', '--remote'].includes(target)) {
  throw new Error(USAGE);
}

const COLUMNS = [
  'serial_no', 'course_code', 'dept_code', 'department', 'course_group', 'grade', 'class_name',
  'is_english', 'is_moocs', 'gender_limit', 'course_name', 'course_name_en', 'credit', 'course_type',
  'term_type', 'teacher', 'time_location', 'limit_count', 'enrolled_count', 'authorize_count',
  'restrictions', 'remarks',
] as const;
const RATING_COLUMNS = ['serial_no', ...RATING_AXES] as const;
const PREENROLL_COLUMNS = ['serial_no', 'pre_enrolled'] as const;
const ROWS_PER_INSERT = 50;

const source = new DatabaseSync(':memory:');
source.exec('PRAGMA foreign_keys = ON;');
source.exec(readFileSync(resolve(sourceArg), 'utf8'));
source.exec(readFileSync(resolve(ratingsArg), 'utf8'));
source.exec(readFileSync(resolve(preenrollArg), 'utf8'));
const rows = source.prepare(`SELECT ${COLUMNS.join(', ')} FROM courses ORDER BY serial_no`).all() as Record<string, unknown>[];
const ratingRows = source.prepare(`SELECT ${RATING_COLUMNS.join(', ')} FROM course_ratings`).all() as Record<string, unknown>[];
const preenrollRows = source
  .prepare(`SELECT ${PREENROLL_COLUMNS.join(', ')} FROM course_preenroll`)
  .all() as Record<string, unknown>[];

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
const slotCols = [
  'serial_no',
  'day',
  'period',
  'location',
  'campus',
  'building_id',
  'building_name',
  'floor',
  'lat',
  'lng',
] as const;

const slotRows = rows.flatMap((r) =>
  parseTimeLocation(String(r.time_location ?? '')).map((s) => {
    const gis = resolveLocation(s.location);
    return [
      r.serial_no,
      s.day,
      s.period,
      s.location,
      gis.campus,
      gis.buildingId,
      gis.buildingName,
      gis.floor,
      gis.coordinates?.lat ?? null,
      gis.coordinates?.lng ?? null,
    ];
  }),
);

const sql = [
  `DROP VIEW IF EXISTS ${t.view};`,
  `DROP TABLE IF EXISTS ${t.ratings};`,
  `DROP TABLE IF EXISTS ${t.preenroll};`,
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
  `CREATE TABLE ${t.slots} (
  serial_no TEXT NOT NULL,
  day INTEGER NOT NULL,
  period TEXT NOT NULL,
  location TEXT NOT NULL,
  campus TEXT,
  building_id TEXT,
  building_name TEXT,
  floor INTEGER,
  lat REAL,
  lng REAL
);`,
  `CREATE INDEX idx_${t.slots}_serial ON ${t.slots}(serial_no);`,
  `CREATE INDEX idx_${t.slots}_time ON ${t.slots}(day, period);`,
  `CREATE INDEX idx_${t.slots}_building ON ${t.slots}(building_id);`,
  `CREATE INDEX idx_${t.slots}_building_name ON ${t.slots}(building_name);`,
  ratingsTableDdl(t.ratings, t.courses),
  preenrollTableDdl(t.preenroll, t.courses),
  `CREATE VIEW ${t.view} AS
SELECT c.*,
  -- Keep in sync with categorizeCourse in scripts/ratings/ratings.ts.
  CASE
    WHEN c.department = '普通體育' THEN '體育'
    WHEN c.department = '共同科' THEN '共同'
    WHEN c.course_type = '通' THEN '通識'
    WHEN c.course_type = '必' THEN '必修'
    ELSE '選修'
  END AS category,
  r.difficulty, r.homework, r.exam_project, r.gain,
  COALESCE(p.pre_enrolled, 0) AS pre_enrolled,
  (
    SELECT GROUP_CONCAT(DISTINCT s.building_name)
    FROM ${t.slots} s
    WHERE s.serial_no = c.serial_no AND s.building_name IS NOT NULL
  ) AS building_names
FROM ${t.courses} c
LEFT JOIN ${t.ratings} r ON r.serial_no = c.serial_no
LEFT JOIN ${t.preenroll} p ON p.serial_no = c.serial_no;`,
  ...inserts(t.courses, COLUMNS, rows.map((r) => COLUMNS.map((c) => r[c]))),
  ...inserts(t.slots, slotCols, slotRows),
  ...inserts(t.ratings, RATING_COLUMNS, ratingRows.map((r) => RATING_COLUMNS.map((c) => r[c]))),
  ...inserts(t.preenroll, PREENROLL_COLUMNS, preenrollRows.map((r) => PREENROLL_COLUMNS.map((c) => r[c]))),
].join('\n\n');

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(backendDir, '.generated', `${t.courses}.sql`);
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, sql);
console.log(`${semester}: ${rows.length} courses, ${slotRows.length} slots, ${ratingRows.length} ratings, ${preenrollRows.length} pre-enrolled -> ${outFile}`);

execFileSync('npx', ['wrangler', 'd1', 'execute', 'shichill-courses', target, `--file=${outFile}`, '--yes'], {
  cwd: backendDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
