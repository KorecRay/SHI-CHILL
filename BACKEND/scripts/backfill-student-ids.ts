import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const BACKEND_DIR = resolve(dirname(SCRIPT), '..');
const COURSES_SQL = resolve(BACKEND_DIR, '../FRONTEND/src/data/sql/courses.sql');

/** Fake IDs only: 4 (bachelor) + 15 (entry year 115) + dept digits + 3-digit serial + S. Inferred format, not official. */
const DEGREE_AND_YEAR = '415';
const UNKNOWN_DEPT = '00';
const PAGE = 10;

export interface PendingUser {
  id: string;
  major_dept: string;
  created_at: number;
}

/** Last two digits of the dept_code behind a department name, or 00 when there is none. */
export function deptDigits(deptCodeOf: ReadonlyMap<string, string>, majorDept: string): string {
  const code = deptCodeOf.get(majorDept) ?? '';
  return /\d{2}$/.test(code) ? code.slice(-2) : UNKNOWN_DEPT;
}

/**
 * Serials count up per prefix (415 + dept digits) in created_at order, continuing after the highest one already
 * taken, so different departments never collide and a rerun only extends the sequence.
 */
export function assignStudentIds(
  users: readonly PendingUser[],
  deptCodeOf: ReadonlyMap<string, string>,
  highestSerial: ReadonlyMap<string, number>,
): { id: string; studentId: string }[] {
  const next = new Map(highestSerial);
  return [...users]
    .sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1))
    .map((u) => {
      const prefix = DEGREE_AND_YEAR + deptDigits(deptCodeOf, u.major_dept);
      const serial = (next.get(prefix) ?? 0) + 1;
      if (serial > 999) throw new Error(`prefix ${prefix} ran out of 3-digit serials`);
      next.set(prefix, serial);
      return { id: u.id, studentId: `${prefix}${String(serial).padStart(3, '0')}S` };
    });
}

export function loadDeptCodes(coursesSql: string): Map<string, string> {
  const db = new DatabaseSync(':memory:');
  db.exec(coursesSql);
  const rows = db.prepare("SELECT DISTINCT department, dept_code FROM courses WHERE department <> '' AND dept_code <> ''").all() as {
    department: string;
    dept_code: string;
  }[];
  return new Map(rows.map((r) => [r.department, r.dept_code]));
}

const sqlText = (s: string) => `'${s.replace(/'/g, "''")}'`;

if (process.argv[1] === SCRIPT) {
  const target = process.argv[2] ?? '--local';
  if (!['--local', '--remote'].includes(target)) throw new Error('usage: npm run backfill-student-ids -- [--local|--remote]');

  // No shell, so SQL with spaces and quotes reaches wrangler as one argument.
  const wrangler = (...args: string[]) =>
    execFileSync(process.execPath, [resolve(BACKEND_DIR, 'node_modules/wrangler/bin/wrangler.js'), 'd1', 'execute', 'shichill-users', target, ...args], {
      cwd: BACKEND_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  const query = <T>(sql: string): T[] => JSON.parse(wrangler('--json', `--command=${sql}`))[0].results;

  const highest = new Map(
    query<{ prefix: string; serial: number }>(
      `SELECT substr(student_id, 1, 5) AS prefix, MAX(CAST(substr(student_id, 6, 3) AS INTEGER)) AS serial
       FROM users WHERE student_id GLOB '${DEGREE_AND_YEAR}[0-9][0-9][0-9][0-9][0-9][A-Z]' GROUP BY prefix`,
    ).map((r) => [r.prefix, r.serial]),
  );

  const pending: PendingUser[] = [];
  for (let after = { created_at: -1, id: '' }; ; ) {
    const page = query<PendingUser>(
      `SELECT id, major_dept, created_at FROM users WHERE student_id IS NULL
       AND (created_at > ${after.created_at} OR (created_at = ${after.created_at} AND id > ${sqlText(after.id)}))
       ORDER BY created_at, id LIMIT ${PAGE}`,
    );
    pending.push(...page);
    const last = page.at(-1);
    if (!last || page.length < PAGE) break;
    after = last;
  }
  if (pending.length === 0) {
    console.log('every user already has a student_id; nothing to backfill');
    process.exit(0);
  }

  const assigned = assignStudentIds(pending, loadDeptCodes(readFileSync(COURSES_SQL, 'utf8')), highest);
  const outFile = resolve(BACKEND_DIR, '.generated', 'backfill-student-ids.sql');
  mkdirSync(dirname(outFile), { recursive: true });
  // student_id IS NULL keeps a rerun (or a user who registered meanwhile) from being overwritten.
  writeFileSync(
    outFile,
    assigned.map((a) => `UPDATE users SET student_id = ${sqlText(a.studentId)} WHERE id = ${sqlText(a.id)} AND student_id IS NULL;`).join('\n'),
  );
  wrangler(`--file=${outFile}`, '--yes');
  const unknown = assigned.filter((a) => a.studentId.slice(3, 5) === UNKNOWN_DEPT).length;
  console.log(`backfilled ${assigned.length} student_id(s) (${unknown} with unknown dept 00) -> ${outFile}`);
}
