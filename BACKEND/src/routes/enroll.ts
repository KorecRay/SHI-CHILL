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
    type Strategy,
    type Submission,
} from '../enrollment/rules';
import type { AppEnv, Env } from '../env';
import { courseTables, parseSemester, type Semester } from '../semesters';

const D1_MAX_BOUND_PARAMS = 100;
const MAX_SEAT_IDS = 100;
const BUFFER_LOST = { error: '請重新送出' } as const;

interface ViewRow {
    serial_no: string;
    course_name: string;
    category: string;
    department: string;
    limit_count: number | null;
    pre_enrolled: number | null;
}

interface EnrollCourse {
    name: string;
    category: Category;
    department: string;
    /** limit_count: the seat count shown to students. */
    limit: number;
    /** Simulated students already holding a seat before enrollment opens; never above limit. */
    preEnrolled: number;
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
                    `SELECT serial_no, course_name, category, department, limit_count, pre_enrolled FROM ${view}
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
            limit: Number(row.limit_count) || 0,
            preEnrolled: Number(row.pre_enrolled) || 0,
        });
    }
    return courses;
}

interface LiveSeat {
    courseId: string;
    strategy: Strategy | null;
    /** limit_count. */
    capacity: number;
    /** fcfs (and closed): pre-enrolled + seats taken; lottery: entries registered, since entries are not seats. */
    taken: number;
    lotteryEntries: number;
}

/** The one place the shown seat count is computed; courses missing from the view are left out. Throws if the DO fails. */
async function liveSeats(
    env: Env,
    semester: Semester,
    ids: string[],
): Promise<{ phase: EnrollPhase; rows: Map<string, EnrollCourse>; seats: Map<string, LiveSeat> }> {
    const rows = await lookupCourses(env.COURSES_DB, semester, ids);
    const enrollment = env.ENROLLMENT_DO.getByName(semester);
    const [phase, counts] = await Promise.all([enrollment.getPhase(), enrollment.getSeats([...rows.keys()])]);
    const seats = new Map<string, LiveSeat>();
    for (const { courseId, seats: taken, lotteryEntries } of counts) {
        const row = rows.get(courseId)!;
        const strategy = strategyFor(phase, row.category);
        seats.set(courseId, {
            courseId,
            strategy,
            capacity: row.limit,
            taken: strategy === 'lottery' ? lotteryEntries : row.preEnrolled + taken,
            lotteryEntries,
        });
    }
    return { phase, rows, seats };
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
        const userId = c.get('userId');
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);

        let ids: string[], scheduled: Set<string>, held: Set<string>, live, status;
        try {
            const [saved, holdings] = await Promise.all([savedCourseIds(c.env, userId, semester), enrollment.getHoldings(userId)]);
            scheduled = new Set(saved);
            held = new Set(holdings.map((h) => h.courseId));
            // Schedule order first, then courses only the server still holds (they are pending drops).
            ids = [...new Set([...saved, ...held])];
            live = await liveSeats(c.env, semester, ids);
            status = await enrollment.getStatus(userId, [...live.rows.keys()]);
        } catch (e) {
            console.error('EnrollmentDO.getStatus failed', e);
            return c.json(BUFFER_LOST, 503);
        }
        const outcomes = new Map(status.courses.map((s) => [s.courseId, s.outcome]));
        return c.json({
            phase: live.phase,
            courses: ids.map((courseId) => {
                const inSchedule = scheduled.has(courseId);
                const isHeld = held.has(courseId);
                const seat = live.seats.get(courseId);
                if (!seat) {
                    return { courseId, strategy: null, capacity: 0, taken: 0, outcome: 'not_found' as const, inSchedule, held: isHeld };
                }
                const { strategy, capacity, taken } = seat;
                return { courseId, strategy, capacity, taken, outcome: outcomes.get(courseId) ?? null, inSchedule, held: isHeld };
            }),
        });
    })
    .get('/enroll/seats', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const ids = [...new Set((c.req.query('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean))];
        if (ids.length > MAX_SEAT_IDS) return c.json({ error: `一次最多查詢 ${MAX_SEAT_IDS} 門課` }, 400);
        if (ids.length === 0) return c.json([]);

        let live;
        try {
            live = await liveSeats(c.env, semester, ids);
        } catch (e) {
            console.error('EnrollmentDO.getSeats failed', e);
            return c.json(BUFFER_LOST, 503);
        }
        return c.json(
            ids.flatMap((id) => {
                const s = live.seats.get(id);
                return s ? [s] : [];
            }),
        );
    })
    .post('/enroll', requireUser, async (c) => {
        const ts = Date.now();
        const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
        const semester = parseSemester(body.semester);
        if (!semester) return c.json({ error: '不支援的學期' }, 400);

        const userId = c.get('userId');
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        let ids: string[], heldIds: string[];
        try {
            const [saved, holdings] = await Promise.all([savedCourseIds(c.env, userId, semester), enrollment.getHoldings(userId)]);
            ids = saved;
            heldIds = holdings.map((h) => h.courseId);
        } catch (e) {
            console.error('EnrollmentDO.getHoldings failed', e);
            return c.json(BUFFER_LOST, 503);
        }
        // Submitting syncs the schedule: an empty one still drops whatever the server holds.
        if (ids.length === 0 && heldIds.length === 0) return c.json({ error: '課表是空的，請先排課並儲存' }, 400);

        const [rows, user] = await Promise.all([
            // Held courses are looked up too, so dropped results carry their names.
            lookupCourses(c.env.COURSES_DB, semester, [...new Set([...ids, ...heldIds])]),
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
                if (!row) return [];
                const { name, category, department, limit, preEnrolled } = row;
                // The DO only ever sees the seats still open to the simulation.
                return [{ courseId: id, name, category, department, capacity: Math.max(0, limit - preEnrolled) }];
            }),
        };

        let decided: CourseResult[];
        let phase: EnrollPhase;
        try {
            decided = submission.courses.length > 0 || heldIds.length > 0 ? await enrollment.submit(submission) : [];
            phase = await enrollment.getPhase();
        } catch (e) {
            console.error('EnrollmentDO.submit failed', e);
            return c.json(BUFFER_LOST, 503);
        }

        const byId = new Map(decided.map((r) => [r.courseId, r]));
        const scheduled = new Set(ids);
        const results: CourseResult[] = [
            ...ids.map((courseId) => byId.get(courseId) ?? { courseId, name: '', strategy: null, outcome: 'not_found' as const }),
            // Courses dropped because they left the schedule; the DO may not know their names.
            ...decided
                .filter((r) => !scheduled.has(r.courseId))
                .map((r) => ({ ...r, name: r.name || rows.get(r.courseId)?.name || '' })),
        ];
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
