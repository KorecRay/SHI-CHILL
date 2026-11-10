import type { Database, SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import coursesUrl from './sql/courses.sql?url';
import { parseTimeLocation } from '../domain/timeLocation';

const DERIVED_SCHEMA = `
CREATE TABLE course_slots (
  serial_no TEXT NOT NULL,
  day INTEGER NOT NULL,
  period TEXT NOT NULL,
  location TEXT NOT NULL
);
CREATE INDEX idx_slots_serial ON course_slots(serial_no);
CREATE INDEX idx_slots_time ON course_slots(day, period);

CREATE VIEW course_view AS
SELECT *,
  CASE
    WHEN department = '普通體育' THEN '體育'
    WHEN department = '共同科' THEN '共同'
    WHEN course_type = '通' THEN '通識'
    WHEN course_type = '必' THEN '必修'
    ELSE '選修'
  END AS category
FROM courses;
`;

async function fetchText(url: string): Promise<string> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`無法載入課程資料 (${res.status})`);
    return res.text();
}

async function build(): Promise<Database> {
    const [{ default: initSqlJs }, courses] = await Promise.all([import('sql.js'), fetchText(coursesUrl)]);
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const db = new SQL.Database();
    db.exec(courses);
    db.exec(DERIVED_SCHEMA);

    const rows = db.exec('SELECT serial_no, time_location FROM courses')[0]?.values ?? [];
    const insert = db.prepare('INSERT INTO course_slots VALUES (?, ?, ?, ?)');
    db.exec('BEGIN');
    for (const [serial, text] of rows) {
        for (const s of parseTimeLocation(String(text ?? ''))) insert.run([serial ?? '', s.day, s.period, s.location]);
    }
    db.exec('COMMIT');
    insert.free();
    return db;
}

let opening: Promise<Database> | null = null;

export function openCourseDb(): Promise<Database> {
    opening ??= build().catch((e: unknown) => {
        opening = null;
        throw e;
    });
    return opening;
}

export type Row = Record<string, SqlValue>;

export function queryAll(db: Database, sql: string, params: Record<string, SqlValue> | SqlValue[] = []): Row[] {
    const stmt = db.prepare(sql);
    try {
        stmt.bind(params);
        const rows: Row[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        return rows;
    } finally {
        stmt.free();
    }
}
