import { Hono } from 'hono';
import { parsePeriodList } from '../../../FRONTEND/src/domain/periods.ts';
import { parseTimeLocation } from '../../../FRONTEND/src/domain/timeLocation.ts';
import type { AppEnv } from '../env';
import { courseTables, parseSemester } from '../semesters';

const MAX_PAGE_SIZE = 200;
// A schedule holds at most 300 + 300 ids (routes/schedule.ts), so one lookup can cover a whole schedule.
const MAX_IDS_PER_LOOKUP = 600;
const D1_MAX_BOUND_PARAMS = 100;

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

type Row = Record<string, unknown>;
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

// The rating columns are NOT NULL and the view LEFT JOINs them, so they are either all present or all NULL.
const toRating = (r: Row) =>
    r.difficulty === null
        ? null
        : {
              difficulty: Number(r.difficulty),
              homework: Number(r.homework),
              examProject: Number(r.exam_project),
              gain: Number(r.gain),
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
        buildingNames: text(r.building_names),
        timeSlots: parseTimeLocation(text(r.time_location)),
        raw,
        rating: toRating(r),
    };
}

const intOrNull = (v: string | undefined) => {
    const n = Number(v);
    return v && Number.isInteger(n) ? n : null;
};

export const courseRoutes = new Hono<AppEnv>()
    .get('/', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const t = courseTables(semester);
        const periods = parsePeriodList(c.req.query('period'));
        if (!periods) return c.json({ error: '不支援的節次' }, 400);

        const page = Math.max(1, intOrNull(c.req.query('page')) ?? 1);
        const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, intOrNull(c.req.query('pageSize')) ?? 50));
        const q = c.req.query('q')?.trim();
        const params = [
            q ? `%${q}%` : null,
            c.req.query('dept') || null,
            c.req.query('type') || null,
            intOrNull(c.req.query('day')),
            periods.length ? JSON.stringify(periods) : null,
        ];
        const filter = `
      (?1 IS NULL OR course_name LIKE ?1 OR teacher LIKE ?1 OR course_code LIKE ?1
        OR serial_no LIKE ?1 OR course_name_en LIKE ?1 OR time_location LIKE ?1 OR building_names LIKE ?1)
      AND (?2 IS NULL OR department = ?2)
      AND (?3 IS NULL OR category = ?3)
      AND ((?4 IS NULL AND ?5 IS NULL) OR EXISTS (
        SELECT 1 FROM ${t.slots} s
        WHERE s.serial_no = v.serial_no AND (?4 IS NULL OR s.day = ?4) AND (?5 IS NULL OR s.period IN (SELECT value FROM json_each(?5)))
      ))`;

        const db = c.env.COURSES_DB;
        const [count, rows] = await db.batch<Row>([
            db.prepare(`SELECT COUNT(*) AS n FROM ${t.view} v WHERE ${filter}`).bind(...params),
            db
                .prepare(`SELECT * FROM ${t.view} v WHERE ${filter} ORDER BY department, course_code, serial_no LIMIT ?6 OFFSET ?7`)
                .bind(...params, pageSize, (page - 1) * pageSize),
        ]);
        return c.json({
            items: (rows?.results ?? []).map(toCourse),
            total: Number(count?.results[0]?.n) || 0,
            page,
            pageSize,
        });
    })
    .get('/depts', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const { results } = await c.env.COURSES_DB.prepare(
            `SELECT DISTINCT department FROM ${courseTables(semester).courses} ORDER BY department`,
        ).all<{ department: string }>();
        return c.json(results.map((r) => r.department));
    })
    .get('/by-ids', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const ids = [...new Set((c.req.query('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean))];
        if (ids.length > MAX_IDS_PER_LOOKUP) return c.json({ error: `一次最多查詢 ${MAX_IDS_PER_LOOKUP} 門課` }, 400);
        if (ids.length === 0) return c.json([]);

        const db = c.env.COURSES_DB;
        const view = courseTables(semester).view;
        const chunks: string[][] = [];
        for (let i = 0; i < ids.length; i += D1_MAX_BOUND_PARAMS) chunks.push(ids.slice(i, i + D1_MAX_BOUND_PARAMS));
        const results = await db.batch<Row>(
            chunks.map((chunk) =>
                db.prepare(`SELECT * FROM ${view} WHERE serial_no IN (${chunk.map(() => '?').join(', ')})`).bind(...chunk),
            ),
        );
        const byId = new Map(results.flatMap((r) => r.results).map((row) => [text(row.serial_no), toCourse(row)]));
        return c.json(ids.flatMap((id) => byId.get(id) ?? []));
    });
