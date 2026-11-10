import { openCourseDb, queryAll, type Row } from '../data/courseDb';
import { COURSE_DATA_SEMESTER } from '../data/semesters';
import { parseTimeLocation } from '../domain/timeLocation';
import type { Course } from '../domain/types';

export interface CourseQuery {
    semester: string;
    q?: string;
    dept?: string;
    day?: number;
    period?: string;
    type?: string;
    page?: number;
    pageSize?: number;
}

export interface CoursePage {
    items: Course[];
    total: number;
    page: number;
    pageSize: number;
}

const FILTER = `
  (:q IS NULL OR course_name LIKE :q OR teacher LIKE :q OR course_code LIKE :q
    OR serial_no LIKE :q OR course_name_en LIKE :q)
  AND (:dept IS NULL OR department = :dept)
  AND (:type IS NULL OR category = :type)
  AND ((:day IS NULL AND :period IS NULL) OR EXISTS (
    SELECT 1 FROM course_slots s
    WHERE s.serial_no = v.serial_no
      AND (:day IS NULL OR s.day = :day)
      AND (:period IS NULL OR s.period = :period)
  ))`;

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

const text = (v: Row[string] | undefined) => (v === null || v === undefined ? '' : String(v));

function toCourse(r: Row): Course {
    const raw: Record<string, unknown> = {};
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

export async function searchCourses(query: CourseQuery): Promise<CoursePage> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.max(1, query.pageSize ?? 50);
    if (query.semester !== COURSE_DATA_SEMESTER) return { items: [], total: 0, page, pageSize };

    const db = await openCourseDb();
    const q = query.q?.trim();
    const params = {
        ':q': q ? `%${q}%` : null,
        ':dept': query.dept || null,
        ':type': query.type || null,
        ':day': query.day ?? null,
        ':period': query.period || null,
    };
    const total = Number(queryAll(db, `SELECT COUNT(*) AS n FROM course_view v WHERE ${FILTER}`, params)[0]?.n) || 0;
    const rows = queryAll(
        db,
        `SELECT * FROM course_view v WHERE ${FILTER} ORDER BY department, course_code, serial_no LIMIT :limit OFFSET :offset`,
        { ...params, ':limit': pageSize, ':offset': (page - 1) * pageSize },
    );
    return { items: rows.map(toCourse), total, page, pageSize };
}

export async function listDepts(semester: string): Promise<string[]> {
    if (semester !== COURSE_DATA_SEMESTER) return [];
    const db = await openCourseDb();
    return queryAll(db, 'SELECT DISTINCT department FROM courses ORDER BY department').map((r) => text(r.department));
}

export async function getCoursesByIds(ids: string[]): Promise<Course[]> {
    if (ids.length === 0) return [];
    const db = await openCourseDb();
    const marks = ids.map(() => '?').join(', ');
    return queryAll(db, `SELECT * FROM course_view WHERE serial_no IN (${marks})`, ids).map(toCourse);
}
