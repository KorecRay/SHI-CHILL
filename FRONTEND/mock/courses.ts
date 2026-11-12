import type { ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { SEMESTERS } from '../src/data/semesters';
import { parsePeriodList } from '../src/domain/periods';
import { parseTimeLocation } from '../src/domain/timeLocation';

type Send = (res: ServerResponse, status: number, body: unknown) => void;
type Row = Record<string, unknown>;

const SQL_FILE = fileURLToPath(new URL('../src/data/sql/courses.sql', import.meta.url));
const MAX_PAGE_SIZE = 200;
const MAX_IDS_PER_LOOKUP = 600;

const DERIVED_SCHEMA = `
CREATE TABLE course_slots (serial_no TEXT NOT NULL, day INTEGER NOT NULL, period TEXT NOT NULL, location TEXT NOT NULL);
CREATE INDEX idx_slots_serial ON course_slots(serial_no);
CREATE VIEW course_view AS
SELECT *,
  CASE
    WHEN department = '普通體育' THEN '體育'
    WHEN department = '共同科' THEN '共同'
    WHEN course_type = '通' THEN '通識'
    WHEN course_type = '必' THEN '必修'
    ELSE '選修'
  END AS category
FROM courses;`;

const RAW_LABELS: [column: string, label: string][] = [
  ['serial_no', '開課序號'],
  ['course_name_en', '英文名稱'],
  ['dept_code', '系所代碼'],
  ['course_group', '組別'],
  ['grade', '年級'],
  ['class_name', '班級'],
  ['course_type', '必／選'],
  ['term_type', '全／半'],
  ['is_english', '全英語'],
  ['is_moocs', 'MOOCs'],
  ['gender_limit', '限性別'],
  ['time_location', '地點時間'],
  ['limit_count', '限修人數'],
  ['enrolled_count', '選修人數'],
  ['authorize_count', '授權碼人數'],
  ['restrictions', '限修條件'],
  ['remarks', '備註'],
];

let db: DatabaseSync | null = null;

function courseDb(): DatabaseSync {
  if (db) return db;
  const next = new DatabaseSync(':memory:');
  next.exec(readFileSync(SQL_FILE, 'utf8'));
  next.exec(DERIVED_SCHEMA);
  const insert = next.prepare('INSERT INTO course_slots VALUES (?, ?, ?, ?)');
  next.exec('BEGIN');
  for (const r of next.prepare('SELECT serial_no, time_location FROM courses').all() as Row[]) {
    for (const s of parseTimeLocation(text(r.time_location))) insert.run(text(r.serial_no), s.day, s.period, s.location);
  }
  next.exec('COMMIT');
  db = next;
  return next;
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

const intOrNull = (v: string | null) => {
  const n = Number(v);
  return v && Number.isInteger(n) ? n : null;
};

function toCourse(r: Row) {
  const raw: Record<string, string> = {};
  for (const [col, label] of RAW_LABELS) {
    const v = text(r[col]);
    if (v !== '') raw[label] = v;
  }
  return {
    id: text(r.serial_no),
    code: text(r.course_code),
    name: text(r.course_name),
    dept: text(r.department),
    teacher: text(r.teacher),
    credits: Number(r.credit) || 0,
    type: text(r.category),
    timeSlots: parseTimeLocation(text(r.time_location)),
    raw,
  };
}

function search(p: URLSearchParams, periods: string[]) {
  const page = Math.max(1, intOrNull(p.get('page')) ?? 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, intOrNull(p.get('pageSize')) ?? 50));
  const q = p.get('q')?.trim();
  const params = [q ? `%${q}%` : null, p.get('dept') || null, p.get('type') || null, intOrNull(p.get('day')), periods.length ? JSON.stringify(periods) : null];
  const filter = `
    (?1 IS NULL OR course_name LIKE ?1 OR teacher LIKE ?1 OR course_code LIKE ?1
      OR serial_no LIKE ?1 OR course_name_en LIKE ?1)
    AND (?2 IS NULL OR department = ?2)
    AND (?3 IS NULL OR category = ?3)
    AND ((?4 IS NULL AND ?5 IS NULL) OR EXISTS (
      SELECT 1 FROM course_slots s
      WHERE s.serial_no = v.serial_no AND (?4 IS NULL OR s.day = ?4) AND (?5 IS NULL OR s.period IN (SELECT value FROM json_each(?5)))
    ))`;
  const d = courseDb();
  const total = Number((d.prepare(`SELECT COUNT(*) AS n FROM course_view v WHERE ${filter}`).get(...params) as Row).n) || 0;
  const rows = d
    .prepare(`SELECT * FROM course_view v WHERE ${filter} ORDER BY department, course_code, serial_no LIMIT ?6 OFFSET ?7`)
    .all(...params, pageSize, (page - 1) * pageSize) as Row[];
  return { items: rows.map(toCourse), total, page, pageSize };
}

function byIds(raw: string | null) {
  const ids = [...new Set((raw ?? '').split(',').map((s) => s.trim()).filter(Boolean))];
  if (ids.length > MAX_IDS_PER_LOOKUP) return null;
  if (ids.length === 0) return [];
  const rows = courseDb()
    .prepare(`SELECT * FROM course_view WHERE serial_no IN (${ids.map(() => '?').join(', ')})`)
    .all(...ids) as Row[];
  const byId = new Map(rows.map((r) => [text(r.serial_no), toCourse(r)]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Mirrors BACKEND/src/routes/courses.ts against the local SQL file; returns false for non-course paths. */
export function handleCourses(path: string, url: URL, res: ServerResponse, send: Send): boolean {
  if (path !== '/courses' && !path.startsWith('/courses/')) return false;
  if (!SEMESTERS.includes(url.searchParams.get('semester') ?? '')) {
    send(res, 400, { error: '不支援的學期' });
    return true;
  }
  if (path === '/courses') {
    const periods = parsePeriodList(url.searchParams.get('period'));
    if (periods) send(res, 200, search(url.searchParams, periods));
    else send(res, 400, { error: '不支援的節次' });
  } else if (path === '/courses/depts') {
    const rows = courseDb().prepare('SELECT DISTINCT department FROM courses ORDER BY department').all() as Row[];
    send(res, 200, rows.map((r) => text(r.department)));
  } else if (path === '/courses/by-ids') {
    const list = byIds(url.searchParams.get('ids'));
    if (list) send(res, 200, list);
    else send(res, 400, { error: `一次最多查詢 ${MAX_IDS_PER_LOOKUP} 門課` });
  } else {
    send(res, 404, { error: '找不到路由' });
  }
  return true;
}
