import { Hono, type Context } from 'hono';
import { adminAuthRoutes, requireAdmin } from '../admin/auth';
import { parseStudentId } from '../auth';
import { drawWithPriority, lotterySeats, type LotteryReason } from '../enrollment/lottery';
import { type Category, ENROLL_PHASES, parseCategory, parsePhase, type Slot, STRATEGY, type Strategy } from '../enrollment/rules';
import type { AppEnv } from '../env';
import { courseTables, parseSemester, type Semester } from '../semesters';
import { courseSlots } from './enroll';

const D1_MAX_BOUND_PARAMS = 100;
const DEFAULT_PAGE = 50;
const MAX_PAGE = 100;
const MAX_COOLDOWN_MINUTES = 120;

const chunks = <T>(xs: T[]): T[][] => {
    const out: T[][] = [];
    for (let i = 0; i < xs.length; i += D1_MAX_BOUND_PARAMS) out.push(xs.slice(i, i + D1_MAX_BOUND_PARAMS));
    return out;
};

function page(c: Context<AppEnv>): { offset: number; limit: number } {
    const n = (v: string | undefined) => (v !== undefined && /^\d+$/.test(v) ? Number(v) : null);
    return {
        offset: n(c.req.query('offset')) ?? 0,
        limit: Math.min(MAX_PAGE, Math.max(1, n(c.req.query('limit')) ?? DEFAULT_PAGE)),
    };
}

interface CourseInfo {
    code: string;
    name: string;
    department: string;
    /** limit_count. */
    capacity: number;
    /** By the phase 1 rules, whatever the current phase: decides whether a course is listed as fcfs or lottery. */
    kind: Strategy | null;
    category: Category | null;
}

async function courseInfo(db: D1Database, semester: Semester, ids: string[]): Promise<Map<string, CourseInfo>> {
    const view = courseTables(semester).view;
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const results = await db.batch<{
        serial_no: string;
        course_code: string | null;
        course_name: string;
        category: string;
        department: string;
        limit_count: number | null;
    }>(
        chunks(unique).map((chunk) =>
            db
                .prepare(
                    `SELECT serial_no, course_code, course_name, category, department, limit_count FROM ${view}
                     WHERE serial_no IN (${chunk.map(() => '?').join(', ')})`,
                )
                .bind(...chunk),
        ),
    );
    return new Map(
        results.flatMap((r) => r.results).map((r) => {
            const capacity = Number(r.limit_count) || 0;
            const category = parseCategory(r.category);
            const info: CourseInfo = {
                code: r.course_code ?? '',
                name: r.course_name,
                department: r.department,
                capacity,
                kind: category ? STRATEGY.phase1[category] : null,
                category,
            };
            return [r.serial_no, info];
        }),
    );
}

export interface LotteryDraw {
    drawId: string;
    drawnAt: number;
    courses: number;
    entries: number;
    winners: number;
    /** Entries skipped because they overlap a first-come seat or a course won earlier in the draw. */
    conflicts: number;
}

/** The semester's draw, or null when it has not been drawn (or was undone). */
export async function lotteryDraw(db: D1Database, semester: Semester): Promise<LotteryDraw | null> {
    const row = await db
        .prepare(
            `SELECT draw_id, MIN(drawn_at) AS drawn_at, COUNT(DISTINCT course_id) AS courses, COUNT(*) AS entries, SUM(won) AS winners,
                    SUM(reason = 'conflict') AS conflicts
             FROM lottery_results WHERE semester = ? GROUP BY draw_id ORDER BY drawn_at DESC LIMIT 1`,
        )
        .bind(semester)
        .first<{ draw_id: string; drawn_at: number; courses: number; entries: number; winners: number | null; conflicts: number | null }>();
    return row
        ? {
              drawId: row.draw_id,
              drawnAt: row.drawn_at,
              courses: row.courses,
              entries: row.entries,
              winners: Number(row.winners) || 0,
              conflicts: Number(row.conflicts) || 0,
          }
        : null;
}

const LOTTERY_READ_PAGE = 500;
// 7 bound params per row: 14 rows stay under D1's 100.
const RESULT_ROWS_PER_INSERT = 14;
// Entrants whose seats one DO call reads; each call is a subrequest, so 2,000 entrants take 4 instead of 2,000.
const HOLDINGS_PER_CALL = 500;
// Roster lookups bind semester and course before the user ids.
const ROSTER_USER_CHUNK = D1_MAX_BOUND_PARAMS - 2;
// The DO caps admin pages at 200; listing every held course walks them at that size.
const DO_PAGE = 200;

interface StudentInfo {
    studentId: string | null;
    name: string;
    majorDept: string;
}

async function students(db: D1Database, userIds: string[]): Promise<Map<string, StudentInfo>> {
    const unique = [...new Set(userIds)];
    if (unique.length === 0) return new Map();
    const results = await db.batch<{ id: string; student_id: string | null; name: string; major_dept: string }>(
        chunks(unique).map((chunk) =>
            db.prepare(`SELECT id, student_id, name, major_dept FROM users WHERE id IN (${chunk.map(() => '?').join(', ')})`).bind(...chunk),
        ),
    );
    return new Map(results.flatMap((r) => r.results).map((r) => [r.id, { studentId: r.student_id, name: r.name, majorDept: r.major_dept }]));
}

async function lotteryReasons(db: D1Database, semester: Semester, courseId: string, userIds: string[]): Promise<Map<string, LotteryReason>> {
    const unique = [...new Set(userIds)];
    if (unique.length === 0) return new Map();
    const parts: string[][] = [];
    for (let i = 0; i < unique.length; i += ROSTER_USER_CHUNK) parts.push(unique.slice(i, i + ROSTER_USER_CHUNK));
    const results = await db.batch<{ user_id: string; won: number; reason: string | null }>(
        parts.map((part) =>
            db
                .prepare(`SELECT user_id, won, reason FROM lottery_results WHERE semester = ? AND course_id = ? AND user_id IN (${part.map(() => '?').join(', ')})`)
                .bind(semester, courseId, ...part),
        ),
    );
    // reason is null only for rows drawn before it existed; won still tells those apart.
    return new Map(
        results.flatMap((r) => r.results).map((r) => [r.user_id, r.reason === 'conflict' ? 'conflict' : r.won === 1 ? 'won' : 'lost'] as const),
    );
}

async function audit(c: Context<AppEnv>, action: string, detail: Record<string, unknown>): Promise<void> {
    await c.env.USERS_DB.prepare('INSERT INTO admin_audit (admin_id, action, detail_json, created_at) VALUES (?, ?, ?, ?)')
        .bind(c.get('adminId'), action, JSON.stringify(detail), Date.now())
        .run();
}

const body = (c: Context<AppEnv>) => c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
const BAD_SEMESTER = { error: '不支援的學期' } as const;

export const adminRoutes = new Hono<AppEnv>()
    .route('/', adminAuthRoutes)
    .use('/overview', requireAdmin)
    .use('/phase', requireAdmin)
    .use('/cooldown', requireAdmin)
    .use('/courses', requireAdmin)
    .use('/courses/*', requireAdmin)
    .use('/students/*', requireAdmin)
    .use('/audit', requireAdmin)
    .use('/lottery', requireAdmin)
    .use('/lottery/*', requireAdmin)
    .get('/overview', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        const [phase, cooldownMs, stats, lottery] = await Promise.all([
            enrollment.getPhase(),
            enrollment.getCooldown(),
            enrollment.adminOverview(),
            lotteryDraw(c.env.USERS_DB, semester),
        ]);
        return c.json({
            semester,
            phase,
            cooldownMinutes: cooldownMs / 60_000,
            submittedUsers: stats.submittedUsers,
            seats: stats.seats,
            lotteryEntries: stats.lotteryEntries,
            lotteryCourses: stats.lotteryCourses,
            load: stats.load,
            lottery,
        });
    })
    .put('/phase', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const phase = parsePhase((await body(c)).phase);
        if (!phase) return c.json({ error: `phase 必須是 ${ENROLL_PHASES.join('、')}` }, 400);
        if (phase === 'phase2') return c.json({ error: '第二階段尚未開放' }, 400);
        // Back in phase 1 students can change their entries, so a draw must be undone first (DELETE /lottery).
        if (phase === 'phase1' && (await lotteryDraw(c.env.USERS_DB, semester))) return c.json({ error: '請先還原抽籤結果' }, 409);
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        const from = await enrollment.getPhase();
        const purged = await enrollment.setPhase(phase);
        await audit(c, 'set_phase', { semester, from, to: phase, ...(purged > 0 ? { purgedLotteryEntries: purged } : {}) });
        return c.json({ semester, phase });
    })
    .get('/lottery', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        return c.json(await lotteryDraw(c.env.USERS_DB, semester));
    })
    .post('/lottery/draw', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        if ((await enrollment.getPhase()) !== 'lottery') return c.json({ error: '只能在抽籤期間開獎' }, 409);
        if (await lotteryDraw(c.env.USERS_DB, semester)) return c.json({ error: '已開獎，請先還原' }, 409);

        // Submissions do nothing during the lottery phase, so the entries cannot change while they are read.
        const entries: { courseId: string; userId: string }[] = [];
        for (let offset = 0; ; offset += LOTTERY_READ_PAGE) {
            const p = await enrollment.listLotteryEntries({ offset, limit: LOTTERY_READ_PAGE });
            entries.push(...p.items);
            if (p.items.length < LOTTERY_READ_PAGE || entries.length >= p.total) break;
        }
        // Each entrant's first-come seats: a lottery course overlapping one goes to the next on the waiting list.
        const entrants = [...new Set(entries.map((e) => e.userId))];
        const seatsOf = new Map<string, string[]>();
        for (let i = 0; i < entrants.length; i += HOLDINGS_PER_CALL) {
            const part = await enrollment.getSeatsOf(entrants.slice(i, i + HOLDINGS_PER_CALL));
            for (const [u, ids] of Object.entries(part)) seatsOf.set(u, ids);
        }
        const lotteryIds = entries.map((e) => e.courseId);
        const [info, slots] = await Promise.all([
            courseInfo(c.env.COURSES_DB, semester, lotteryIds),
            courseSlots(c.env.COURSES_DB, semester, [...lotteryIds, ...[...seatsOf.values()].flat()]),
        ]);
        const category = new Map<string, '體育' | '通識'>();
        for (const [id, i] of info) if (i.category === '體育' || i.category === '通識') category.set(id, i.category);
        const held = new Map<string, Slot[]>([...seatsOf].map(([u, ids]) => [u, ids.flatMap((id) => slots.get(id) ?? [])]));
        const outcomes = drawWithPriority({ entries, seats: lotterySeats(info), slots, category, held });

        const drawId = crypto.randomUUID();
        const drawnAt = Date.now();
        const db = c.env.USERS_DB;
        const inserts: D1PreparedStatement[] = [];
        for (let i = 0; i < outcomes.length; i += RESULT_ROWS_PER_INSERT) {
            const rows = outcomes.slice(i, i + RESULT_ROWS_PER_INSERT);
            inserts.push(
                db
                    .prepare(
                        `INSERT INTO lottery_results (semester, course_id, user_id, won, reason, draw_id, drawn_at) VALUES ${rows.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
                    )
                    .bind(...rows.flatMap((r) => [semester, r.courseId, r.userId, r.reason === 'won' ? 1 : 0, r.reason, drawId, drawnAt])),
            );
        }
        try {
            // One batch is one transaction: a concurrent draw collides on the primary key and writes nothing.
            if (inserts.length > 0) await db.batch(inserts);
        } catch (e) {
            if (String(e).includes('UNIQUE')) return c.json({ error: '已開獎，請先還原' }, 409);
            throw e;
        }
        const result = {
            drawId,
            courses: new Set(outcomes.map((o) => o.courseId)).size,
            entries: outcomes.length,
            winners: outcomes.filter((o) => o.reason === 'won').length,
            conflicts: outcomes.filter((o) => o.reason === 'conflict').length,
        };
        await audit(c, 'draw_lottery', { semester, ...result });
        return c.json(result);
    })
    .delete('/lottery', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const draw = await lotteryDraw(c.env.USERS_DB, semester);
        const { meta } = await c.env.USERS_DB.prepare('DELETE FROM lottery_results WHERE semester = ?').bind(semester).run();
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        const from = await enrollment.getPhase();
        await enrollment.setPhase('phase1');
        const deleted = meta.changes ?? 0;
        await audit(c, 'undo_lottery', { semester, drawId: draw?.drawId ?? null, deleted, from, to: 'phase1' });
        return c.json({ deleted });
    })
    .put('/cooldown', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const minutes = (await body(c)).minutes;
        if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 0 || minutes > MAX_COOLDOWN_MINUTES) {
            return c.json({ error: `minutes 必須是 0–${MAX_COOLDOWN_MINUTES} 的整數` }, 400);
        }
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        const fromMs = await enrollment.getCooldown();
        await enrollment.setCooldown(minutes * 60_000);
        await audit(c, 'set_cooldown', { semester, fromMinutes: fromMs / 60_000, toMinutes: minutes });
        return c.json({ semester, cooldownMinutes: minutes });
    })
    .get('/courses', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const kind = c.req.query('kind');
        if (kind !== 'fcfs' && kind !== 'lottery') return c.json({ error: 'kind 必須是 fcfs 或 lottery' }, 400);
        // The table a course sits in is not its kind (rules change; 共同 used to be a lottery), so every held course of
        // that table is read, classified by its category under the phase 1 rules, then paged here.
        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        const held: { courseId: string; count: number }[] = [];
        for (let offset = 0; ; offset += DO_PAGE) {
            const p = await enrollment.adminCourses({ kind, offset, limit: DO_PAGE });
            held.push(...p.items);
            if (p.items.length < DO_PAGE || held.length >= p.total) break;
        }
        const info = await courseInfo(c.env.COURSES_DB, semester, held.map((i) => i.courseId));
        const matching = held.flatMap((i) => {
            const ci = info.get(i.courseId);
            return ci?.kind === kind ? [{ ...i, ci }] : [];
        });
        const { offset, limit } = page(c);
        return c.json({
            items: matching.slice(offset, offset + limit).map(({ courseId, count, ci }) => ({
                courseId,
                code: ci.code,
                serial: courseId,
                name: ci.name,
                dept: ci.department,
                count,
                capacity: ci.capacity,
            })),
            total: matching.length,
            offset,
            limit,
        });
    })
    .get('/courses/:id/roster', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const kind = c.req.query('kind');
        if (kind !== undefined && kind !== 'fcfs' && kind !== 'lottery') return c.json({ error: 'kind 必須是 fcfs 或 lottery' }, 400);
        // Without kind the DO picks fcfs when the course has seats, otherwise its lottery pool; the response says which.
        const courseId = c.req.param('id');
        const result = await c.env.ENROLLMENT_DO.getByName(semester).adminRoster(courseId, { ...page(c), ...(kind ? { kind } : {}) });
        const userIds = result.items.map((i) => i.userId);
        const [who, drawn] = await Promise.all([
            students(c.env.USERS_DB, userIds),
            result.kind === 'lottery' ? lotteryReasons(c.env.USERS_DB, semester, courseId, userIds) : Promise.resolve(new Map<string, LotteryReason>()),
        ]);
        return c.json({
            ...result,
            items: result.items.map((i) => ({
                ...i,
                studentId: who.get(i.userId)?.studentId ?? null,
                name: who.get(i.userId)?.name ?? '',
                majorDept: who.get(i.userId)?.majorDept ?? '',
                // Only once drawn: an entry without a result (not drawn yet, or undone) carries no `won` or `reason`.
                ...(drawn.has(i.userId) ? { won: drawn.get(i.userId) === 'won', reason: drawn.get(i.userId) } : {}),
            })),
        });
    })
    .get('/students/:studentId', async (c) => {
        const semester = parseSemester(c.req.query('semester'));
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const studentId = parseStudentId(c.req.param('studentId'));
        if (!studentId) return c.json({ error: '學號格式錯誤' }, 400);
        const user = await c.env.USERS_DB.prepare('SELECT id, email, name, major_dept, student_id FROM users WHERE student_id = ?')
            .bind(studentId)
            .first<{ id: string; email: string; name: string; major_dept: string; student_id: string }>();
        if (!user) return c.json({ error: '找不到這個學號' }, 404);
        const { holdings, lastSubmitAt } = await c.env.ENROLLMENT_DO.getByName(semester).adminStudent(user.id);
        const info = await courseInfo(c.env.COURSES_DB, semester, holdings.map((h) => h.courseId));
        return c.json({
            student: { id: user.id, studentId: user.student_id, email: user.email, name: user.name, majorDept: user.major_dept },
            lastSubmitAt,
            holdings: holdings.map((h) => ({
                ...h,
                code: info.get(h.courseId)?.code ?? '',
                name: info.get(h.courseId)?.name ?? '',
                department: info.get(h.courseId)?.department ?? '',
            })),
        });
    })
    .get('/audit', async (c) => {
        const { offset, limit } = page(c);
        const db = c.env.USERS_DB;
        const [count, rows] = await db.batch([
            db.prepare('SELECT COUNT(*) AS n FROM admin_audit'),
            db
                .prepare(
                    `SELECT a.id, a.admin_id, COALESCE(ad.username, a.admin_id) AS admin, a.action, a.detail_json, a.created_at
                     FROM admin_audit a LEFT JOIN admins ad ON ad.id = a.admin_id
                     ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
                )
                .bind(limit, offset),
        ]);
        const items = ((rows?.results ?? []) as { id: number; admin: string; action: string; detail_json: string; created_at: number }[]).map((r) => ({
            id: r.id,
            admin: r.admin,
            action: r.action,
            detail: JSON.parse(r.detail_json) as unknown,
            createdAt: r.created_at,
        }));
        return c.json({ items, total: Number((count?.results[0] as { n: number } | undefined)?.n) || 0, offset, limit });
    })
    .post('/sim/promote', async (c) => {
        const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
        const semester = parseSemester(body.semester);
        if (!semester) return c.json(BAD_SEMESTER, 400);
        const batchSize = Math.min(10, Math.max(1, Math.floor(Number(body.batchSize) || 10)));
        const enroll = body.enroll !== false;

        const db = c.env.USERS_DB;
        const { results: batch } = await db
            .prepare(
                `SELECT id, email, password_hash, password_salt, password_iter, name, major_dept, student_id, schedule_json
                 FROM sim_accounts WHERE promoted_at IS NULL ORDER BY id LIMIT ?`,
            )
            .bind(batchSize)
            .all<{
                id: string;
                email: string;
                password_hash: string;
                password_salt: string;
                password_iter: number;
                name: string;
                major_dept: string;
                student_id: string;
                schedule_json: string;
            }>();

        if (batch.length === 0) {
            return c.json({ promoted: 0, remaining: 0, enrolled: 0, phase: await c.env.ENROLLMENT_DO.getByName(semester).getPhase() });
        }

        const now = Date.now();
        await db.batch(
            batch.map((u) =>
                db
                    .prepare(
                        `INSERT OR IGNORE INTO users (id, email, password_hash, password_salt, password_iter, name, major_dept, student_id, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    )
                    .bind(u.id, u.email, u.password_hash, u.password_salt, u.password_iter, u.name, u.major_dept, u.student_id, now),
            ),
        );

        const parsed = batch.map((u) => {
            const data = JSON.parse(u.schedule_json) as { scheduledCourseIds?: string[]; takenCodes?: string[] };
            return {
                u,
                scheduledCourseIds: Array.isArray(data.scheduledCourseIds) ? data.scheduledCourseIds : [],
                takenCodes: Array.isArray(data.takenCodes) ? data.takenCodes : [],
            };
        });

        const enrollment = c.env.ENROLLMENT_DO.getByName(semester);
        const phase = await enrollment.getPhase();
        const shouldEnroll = enroll && (phase === 'phase1' || phase === 'phase2');

        const courseMap = new Map<string, { name: string; category: NonNullable<ReturnType<typeof parseCategory>>; department: string; capacity: number }>();
        if (shouldEnroll) {
            const allIds = [...new Set(parsed.flatMap((p) => p.scheduledCourseIds))];
            const view = courseTables(semester).view;
            if (allIds.length > 0) {
                const res = await c.env.COURSES_DB.batch<{
                    serial_no: string;
                    course_name: string;
                    category: string;
                    department: string;
                    limit_count: number | null;
                    pre_enrolled: number | null;
                }>(
                    chunks(allIds).map((chunk) =>
                        c.env.COURSES_DB.prepare(
                            `SELECT serial_no, course_name, category, department, limit_count, pre_enrolled FROM ${view}
                             WHERE serial_no IN (${chunk.map(() => '?').join(', ')})`,
                        ).bind(...chunk),
                    ),
                );
                for (const r of res.flatMap((x) => x.results)) {
                    const cat = parseCategory(r.category);
                    if (!cat) continue;
                    const limit = Number(r.limit_count) || 0;
                    const pre = Number(r.pre_enrolled) || 0;
                    courseMap.set(r.serial_no, {
                        name: r.course_name,
                        category: cat,
                        department: r.department,
                        capacity: Math.max(0, limit - pre),
                    });
                }
            }
        }

        // Each account has its own UserDO, and the EnrollmentDO already groups submissions that arrive in one window,
        // so the batch runs side by side instead of paying that window once per account.
        const enrolled = await Promise.all(parsed.map(async ({ u, scheduledCourseIds, takenCodes }) => {
            const userDo = c.env.USER_DO.getByName(u.id);
            const curSched = await userDo.getSchedule(semester);
            await userDo.putSchedule(
                {
                    semester,
                    majorDept: u.major_dept,
                    scheduledCourseIds,
                    holdingCourseIds: [],
                    settings: curSched?.settings ?? { colorMode: 0, showPeriodTime: true },
                },
                curSched?.version ?? 0,
            );
            if (takenCodes.length > 0) {
                const curCred = await userDo.getCredits();
                await userDo.putCredits({ takenCodes, custom: curCred.custom }, curCred.version);
            }
            if (shouldEnroll && scheduledCourseIds.length > 0) {
                const courses = scheduledCourseIds.flatMap((id) => {
                    const info = courseMap.get(id);
                    return info ? [{ courseId: id, ...info }] : [];
                });
                if (courses.length > 0) {
                    const outcome = await enrollment.submit({
                        requestId: crypto.randomUUID(),
                        userId: u.id,
                        majorDept: u.major_dept,
                        ts: Date.now(),
                        courses,
                    });
                    return Array.isArray(outcome);
                }
            }
            return false;
        }));
        const enrolledCount = enrolled.filter(Boolean).length;

        await db.batch([
            ...batch.map((u) => db.prepare('UPDATE sim_accounts SET promoted_at = ? WHERE id = ?').bind(now, u.id)),
        ]);
        const rem = await db.prepare('SELECT COUNT(*) AS n FROM sim_accounts WHERE promoted_at IS NULL').first<{ n: number }>();

        return c.json({ promoted: batch.length, remaining: Number(rem?.n) || 0, enrolled: enrolledCount, phase });
    })
    .post('/sim/reset', async (c) => {
        const db = c.env.USERS_DB;
        await db.batch([
            db.prepare("DELETE FROM users WHERE id LIKE 'sim_%'"),
            db.prepare('UPDATE sim_accounts SET promoted_at = NULL'),
        ]);
        return c.json({ success: true });
    });
