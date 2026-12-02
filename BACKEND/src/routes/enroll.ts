import { Hono } from 'hono';
import { requireUser } from '../auth';
import {
    parseCategory,
    strategyFor,
    type Category,
    type CourseResult,
    type EnrollPhase,
    type EnrollResponse,
    type Holding,
    type Slot,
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

interface EnrollResultRow {
    courseId: string;
    code: string;
    name: string;
    kind: Strategy;
    /** pending: a lottery entry not drawn yet (or the draw was undone). */
    outcome: 'enrolled' | 'won' | 'lost' | 'conflict' | 'pending';
}

/** Each course's periods from course_slots; a course with none is left out (never checked for overlaps). */
export async function courseSlots(db: D1Database, semester: Semester, ids: string[]): Promise<Map<string, Slot[]>> {
    const table = courseTables(semester).slots;
    const unique = [...new Set(ids)];
    const chunks: string[][] = [];
    for (let i = 0; i < unique.length; i += D1_MAX_BOUND_PARAMS) chunks.push(unique.slice(i, i + D1_MAX_BOUND_PARAMS));
    if (chunks.length === 0) return new Map();
    const results = await db.batch<{ serial_no: string; day: number; period: string }>(
        chunks.map((chunk) =>
            db.prepare(`SELECT serial_no, day, period FROM ${table} WHERE serial_no IN (${chunk.map(() => '?').join(', ')})`).bind(...chunk),
        ),
    );
    const slots = new Map<string, Slot[]>();
    for (const r of results.flatMap((x) => x.results)) {
        const list = slots.get(r.serial_no) ?? [];
        list.push({ day: Number(r.day), period: String(r.period) });
        slots.set(r.serial_no, list);
    }
    return slots;
}

async function courseNames(db: D1Database, semester: Semester, ids: string[]): Promise<Map<string, { code: string; name: string }>> {
    const view = courseTables(semester).view;
    const unique = [...new Set(ids)];
    const chunks: string[][] = [];
    for (let i = 0; i < unique.length; i += D1_MAX_BOUND_PARAMS) chunks.push(unique.slice(i, i + D1_MAX_BOUND_PARAMS));
    if (chunks.length === 0) return new Map();
    const results = await db.batch<{ serial_no: string; course_code: string | null; course_name: string }>(
        chunks.map((chunk) =>
            db
                .prepare(`SELECT serial_no, course_code, course_name FROM ${view} WHERE serial_no IN (${chunk.map(() => '?').join(', ')})`)
                .bind(...chunk),
        ),
    );
    return new Map(results.flatMap((r) => r.results).map((r) => [r.serial_no, { code: r.course_code ?? '', name: r.course_name }]));
}

/** The course list always comes from the saved schedule, never from the request body. */
async function savedCourseIds(env: Env, userId: string, semester: Semester): Promise<string[]> {
    const doc = await env.USER_DO.getByName(userId).getSchedule(semester);
    return doc?.scheduledCourseIds ?? [];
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
            cooldownUntil: status.cooldownUntil,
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
    .get('/enroll/results', requireUser, async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json({ error: '不支援的學期' }, 400);
        const userId = c.get('userId');
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);

        let phase: EnrollPhase, holdings: Holding[];
        try {
            [phase, holdings] = await Promise.all([enrollment.getPhase(), enrollment.getHoldings(userId)]);
        } catch (e) {
            console.error('EnrollmentDO.getHoldings failed', e);
            return c.json(BUFFER_LOST, 503);
        }
        const db = c.env.USERS_DB;
        const [results, draw, names] = await Promise.all([
            db
                .prepare('SELECT course_id, won, reason FROM lottery_results WHERE semester = ? AND user_id = ?')
                .bind(semester, userId)
                .all<{ course_id: string; won: number; reason: string | null }>(),
            db.prepare('SELECT MIN(drawn_at) AS drawn_at FROM lottery_results WHERE semester = ?').bind(semester).first<{ drawn_at: number | null }>(),
            courseNames(c.env.COURSES_DB, semester, holdings.map((h) => h.courseId)),
        ]);
        // reason is null only for rows drawn before it existed; won still tells those apart.
        const drawn = new Map(
            results.results.map((r) => [r.course_id, r.reason === 'conflict' ? 'conflict' : r.won === 1 ? 'won' : 'lost'] as const),
        );
        // The holdings decide what is listed; a lottery entry with no result yet is waiting for the draw.
        const items: EnrollResultRow[] = holdings.map(({ courseId, kind }) => ({
            courseId,
            code: names.get(courseId)?.code ?? '',
            name: names.get(courseId)?.name ?? '',
            kind: kind === 'seat' ? 'fcfs' : 'lottery',
            outcome: kind === 'seat' ? 'enrolled' : (drawn.get(courseId) ?? 'pending'),
        }));
        return c.json({ phase, drawnAt: draw?.drawn_at ?? null, items });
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

        const [rows, slots, user] = await Promise.all([
            // Held courses are looked up too, so dropped results carry their names.
            lookupCourses(c.env.COURSES_DB, semester, [...new Set([...ids, ...heldIds])]),
            // The DO refuses a first-come course that overlaps another first-come seat, so it needs every period.
            courseSlots(c.env.COURSES_DB, semester, ids),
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
                return [
                    { courseId: id, name, category, department, capacity: Math.max(0, limit - preEnrolled), ...(slots.has(id) ? { slots: slots.get(id) } : {}) },
                ];
            }),
        };

        let decided: CourseResult[];
        let phase: EnrollPhase;
        try {
            // Nothing to add or drop (every scheduled id unknown): skip the DO, so it neither queues nor starts a cooldown.
            const outcome = submission.courses.length > 0 || heldIds.length > 0 ? await enrollment.submit(submission) : [];
            // The DO checks the cooldown before queueing, so a refused submission takes no seat and does not reset it.
            if ('cooldownUntil' in outcome) return c.json({ error: '送出太頻繁', cooldownUntil: outcome.cooldownUntil }, 429);
            decided = outcome;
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
    });
