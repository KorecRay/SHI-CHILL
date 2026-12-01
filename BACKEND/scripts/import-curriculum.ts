import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const BACKEND_DIR = resolve(dirname(SCRIPT), '..');

/** Every student uses this year's maps; the plan assumes graduation rules do not change between years. */
export const CURRICULUM_YEAR = '115';
export const CURRICULUM_SQL = resolve(BACKEND_DIR, '../FRONTEND/src/data/curriculum/curriculum_maps.sql');
export const COURSES_SQL = resolve(BACKEND_DIR, '../FRONTEND/src/data/sql/courses.sql');

const TABLES = ['curriculum_maps', 'curriculum_courses'] as const;
const ROWS_PER_INSERT = 50;
// D1 rejects a single statement over 100 KB; one map's structure_json alone can be ~80 KB.
const MAX_STATEMENT_BYTES = 90_000;

const lit = (v: unknown): string => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};

function inserts(table: string, rows: Record<string, unknown>[]): string[] {
  const cols = Object.keys(rows[0] ?? {});
  const head = `INSERT INTO ${table} (${cols.join(', ')}) VALUES\n`;
  const out: string[] = [];
  let batch: string[] = [];
  let bytes = head.length;
  const flush = () => {
    if (batch.length > 0) out.push(`${head}${batch.join(',\n')};`);
    batch = [];
    bytes = head.length;
  };
  for (const row of rows) {
    const values = `(${cols.map((c) => lit(row[c])).join(', ')})`;
    const size = Buffer.byteLength(values) + 2;
    if (batch.length >= ROWS_PER_INSERT || (batch.length > 0 && bytes + size > MAX_STATEMENT_BYTES)) flush();
    batch.push(values);
    bytes += size;
  }
  flush();
  return out;
}

export interface CurriculumImport {
  sql: string;
  maps: Record<string, unknown>[];
  courses: Record<string, unknown>[];
}

/** One year of maps as a self-contained script: drop, recreate with the source's own DDL and indexes, insert. */
export function buildCurriculumSql(sourceSql: string, year: string = CURRICULUM_YEAR): CurriculumImport {
  const db = new DatabaseSync(':memory:');
  db.exec(sourceSql);
  const ddl = db
    .prepare(`SELECT type, name, sql FROM sqlite_master WHERE tbl_name IN (${TABLES.map(() => '?').join(', ')}) AND sql IS NOT NULL`)
    .all(...TABLES) as { type: string; name: string; sql: string }[];
  const tables = TABLES.map((t) => ddl.find((d) => d.type === 'table' && d.name === t)?.sql);
  if (tables.some((t) => !t)) throw new Error(`source SQL must define ${TABLES.join(' and ')}`);
  const indexes = ddl.filter((d) => d.type === 'index').map((d) => `${d.sql.replace(/^CREATE INDEX (?!IF NOT EXISTS)/, 'CREATE INDEX IF NOT EXISTS ')};`);

  const maps = db.prepare('SELECT * FROM curriculum_maps WHERE year = ? ORDER BY id').all(year) as Record<string, unknown>[];
  const courses = db
    .prepare('SELECT c.* FROM curriculum_courses c JOIN curriculum_maps m ON m.id = c.map_id WHERE m.year = ? ORDER BY c.id')
    .all(year) as Record<string, unknown>[];
  if (maps.length === 0) throw new Error(`no curriculum maps for year ${year}`);

  const sql = [
    'DROP TABLE IF EXISTS curriculum_courses;',
    'DROP TABLE IF EXISTS curriculum_maps;',
    ...tables.map((t) => `${t};`),
    ...indexes,
    ...inserts('curriculum_maps', maps),
    ...inserts('curriculum_courses', courses),
  ].join('\n\n');
  return { sql, maps, courses };
}

/** Maps whose dept_code has no department in the course catalog, so no student could ever be matched to them. */
export function unmatchedMaps(maps: Record<string, unknown>[], coursesSql: string): { deptCode: string; deptName: string }[] {
  const db = new DatabaseSync(':memory:');
  db.exec(coursesSql);
  const known = new Set(
    (db.prepare("SELECT DISTINCT dept_code FROM courses WHERE department IS NOT NULL AND department <> ''").all() as { dept_code: string }[]).map(
      (r) => r.dept_code,
    ),
  );
  return maps
    .filter((m) => !known.has(String(m.dept_code)))
    .map((m) => ({ deptCode: String(m.dept_code), deptName: String(m.dept_name) }));
}

if (process.argv[1] === SCRIPT) {
  const target = process.argv[2] ?? '--local';
  if (!['--local', '--remote'].includes(target)) throw new Error('usage: npm run import-curriculum -- [--local|--remote]');

  const { sql, maps, courses } = buildCurriculumSql(readFileSync(CURRICULUM_SQL, 'utf8'));
  const unmatched = unmatchedMaps(maps, readFileSync(COURSES_SQL, 'utf8'));
  if (unmatched.length > 0) {
    console.warn(`${unmatched.length} map(s) have no matching department in courses.sql:`);
    for (const u of unmatched) console.warn(`  ${u.deptCode} ${u.deptName}`);
  } else {
    console.log(`all ${maps.length} maps match a department in courses.sql`);
  }

  const outFile = resolve(BACKEND_DIR, '.generated', `curriculum_${CURRICULUM_YEAR}.sql`);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, sql);
  console.log(`${CURRICULUM_YEAR}: ${maps.length} maps, ${courses.length} courses -> ${outFile}`);

  execFileSync('npx', ['wrangler', 'd1', 'execute', 'shichill-courses', target, `--file=${outFile}`, '--yes'], {
    cwd: BACKEND_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}
