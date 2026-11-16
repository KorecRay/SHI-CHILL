import { Hono } from 'hono';
import { requireUser } from '../auth';
import {
    ENROLL_PHASES,
    parseCategory,
    parsePhase,
    strategyFor,
    type Category,
    type CourseResult,
    type EnrollPhase,
    type EnrollResponse,
    type Submission,
} from '../enrollment/rules';
import type { AppEnv, Env } from '../env';
import { courseTables, parseSemester, type Semester } from '../semesters';

const D1_MAX_BOUND_PARAMS = 100;
const BUFFER_LOST = { error: '請重新送出' } as const;

interface ViewRow {
    serial_no: string;
    course_name: string;
    category: string;
    department: string;
    limit_count: number | null;
}

interface EnrollCourse {
    name: string;
    category: Category;
    department: string;
    capacity: number;
}

/** Courses missing from course_view (or with an unknown category) are left out, so callers report them as not_found. */
async function lookupCourses(db: D1Database, semester: Semester, ids: string[]): Promise<Map<string, EnrollCourse>> {
    const view = courseTables(semester).view;
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += D1_MAX_BOUND_PARAMS) chunks.push(ids.slice(i, i + D1_MAX_BOUND_PARAMS));
    if (chunks.length === 0) return new Map();
    const results = await db.batch<ViewRow>(
        chunks.map((chunk) =>
            db
                .prepare(
                    `SELECT serial_no, course_name, category, department, limit_count FROM ${view}
                     WHERE serial_no IN (${chunk.map(() => '?').join(', ')})`,
                )
                .bind(...chunk),
        ),
    );
    const courses = new Map<string, EnrollCourse>();
    for (const row of results.flatMap((r) => r.results)) {
        const category = parseCategory(row.category);
        if (!category) continue;
        courses.set(row.serial_no, {
            name: row.course_name,
            category,
            department: row.department,
            capacity: Number(row.limit_count) || 0,
        });
    }
    return courses;
}

/** The course list always comes from the saved schedule, never from the request body. */
async function savedCourseIds(env: Env, userId: string, semester: Semester): Promise<string[]> {
    const doc = await env.USER_DO.getByName(userId).getSchedule(semester);
    return doc?.scheduledCourseIds ?? [];
}

// Hashing both sides first makes the comparison constant-time regardless of the tokens' lengths.
async function tokenMatches(given: string, expected: string): Promise<boolean> {
    const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
    const [a, b] = await Promise.all([digest(given), digest(expected)]);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
    return diff === 0;
}

export const enrollRoutes = new Hono<AppEnv>()
    .get('/enroll/status', requireUser, async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const ids = await savedCourseIds(c.env, c.get('userId'), semester);
        const rows = await lookupCourses(c.env.COURSES_DB, semester, ids);

        let status;
        try {
            status = await c.env.ENROLLMENT_DO.getByName(semester).getStatus(c.get('userId'), [...rows.keys()]);
        } catch (e) {
            console.error('EnrollmentDO.getStatus failed', e);
            return c.json(BUFFER_LOST, 503);
        }
        const byId = new Map(status.courses.map((s) => [s.courseId, s]));
        return c.json({
            phase: status.phase,
            courses: ids.map((courseId) => {
                const row = rows.get(courseId);
                if (!row) return { courseId, strategy: null, capacity: 0, taken: 0, outcome: 'not_found' as const };
                const s = byId.get(courseId);
                return {
                    courseId,
                    strategy: strategyFor(status.phase, row.category),
                    capacity: row.capacity,
                    taken: s?.taken ?? 0,
                    outcome: s?.outcome ?? null,
                };
            }),
        });
    })
    .post('/enroll', requireUser, async (c) => {
        const ts = Date.now();
        const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
        const semester = parseSemester(body.semester);
        if (!semester) return c.json({ error: '不支援的學期' }, 400);

        const userId = c.get('userId');
        const ids = await savedCourseIds(c.env, userId, semester);
        if (ids.length === 0) return c.json({ error: '課表是空的，請先排課並儲存' }, 400);

        const [rows, user] = await Promise.all([
            lookupCourses(c.env.COURSES_DB, semester, ids),
            c.env.USERS_DB.prepare('SELECT major_dept FROM users WHERE id = ?').bind(userId).first<{ major_dept: string }>(),
        ]);
        if (!user) return c.json({ error: '帳號不存在' }, 401);

        const submission: Submission = {
            requestId: crypto.randomUUID(),
            userId,
            majorDept: user.major_dept,
            ts,
            courses: ids.flatMap((id) => {
                const row = rows.get(id);
                return row ? [{ courseId: id, ...row }] : [];
            }),
        };

        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        let decided: CourseResult[];
        let phase: EnrollPhase;
        try {
            decided = submission.courses.length > 0 ? await enrollment.submit(submission) : [];
            phase = await enrollment.getPhase();
        } catch (e) {
            console.error('EnrollmentDO.submit failed', e);
            return c.json(BUFFER_LOST, 503);
        }

        const byId = new Map(decided.map((r) => [r.courseId, r]));
        const results: CourseResult[] = ids.map(
            (courseId) => byId.get(courseId) ?? { courseId, name: '', strategy: null, outcome: 'not_found' },
        );
        return c.json({ phase, submittedAt: ts, results } satisfies EnrollResponse);
    })
    .put('/admin/enroll/phase', async (c) => {
        const adminToken = c.env.ADMIN_TOKEN;
        if (!adminToken) return c.json({ error: '找不到路由' }, 404);
        const given = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
        if (!(await tokenMatches(given, adminToken))) return c.json({ error: '管理權杖錯誤' }, 401);

        const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
        const semester = parseSemester(body.semester);
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const phase = parsePhase(body.phase);
        if (!phase) return c.json({ error: `phase 必須是 ${ENROLL_PHASES.join('、')}` }, 400);

        await c.env.ENROLLMENT_DO.getByName(semester).setPhase(phase);
        return c.json({ semester, phase });
    });
