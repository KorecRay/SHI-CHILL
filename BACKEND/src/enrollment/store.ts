import { type Category, type EnrollPhase, type Holding, isOpenPhase, STRATEGY } from './rules';
import type { Pool } from './allocate';

type SqlValue = string | number | null;

/** The slice of SQLite the DO and the tests both offer: DO storage in production, node:sqlite in tests. */
export interface Sql {
    all<T>(query: string, ...params: SqlValue[]): T[];
    script(sql: string): void;
}

export const ENROLLMENT_SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS course_caps (
    course_id TEXT PRIMARY KEY,
    category  TEXT NOT NULL,
    capacity  INTEGER NOT NULL,
    reserved  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS seats (
    course_id  TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    pool       TEXT NOT NULL CHECK (pool IN ('reserved', 'general')),
    ts         INTEGER NOT NULL,
    request_id TEXT NOT NULL,
    decided_at INTEGER NOT NULL,
    PRIMARY KEY (course_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS lottery_entries (
    course_id  TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    ts         INTEGER NOT NULL,
    request_id TEXT NOT NULL,
    PRIMARY KEY (course_id, user_id)
  );
  -- Remembers a 'full' answer so the status survives a page reload.
  CREATE TABLE IF NOT EXISTS full_marks (
    course_id TEXT NOT NULL,
    user_id   TEXT NOT NULL,
    ts        INTEGER NOT NULL,
    PRIMARY KEY (course_id, user_id)
  );
  -- The last accepted submission per user; the cooldown counts from here.
  CREATE TABLE IF NOT EXISTS submissions (
    user_id         TEXT PRIMARY KEY,
    last_submit_at  INTEGER NOT NULL,
    last_request_id TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_seats_user ON seats(user_id);
  CREATE INDEX IF NOT EXISTS idx_lottery_user ON lottery_entries(user_id);
  -- Roster order, so a page of 50 reads 50 index entries instead of every holder of the course.
  CREATE INDEX IF NOT EXISTS idx_seats_roster ON seats(course_id, ts, request_id, user_id);
  CREATE INDEX IF NOT EXISTS idx_lottery_roster ON lottery_entries(course_id, ts, request_id, user_id);
  -- Kept in step with seats / lottery_entries on every write, so reads never COUNT(*) over them:
  -- DO SQLite bills every row a query scans.
  CREATE TABLE IF NOT EXISTS course_counts (
    course_id      TEXT PRIMARY KEY,
    seats_reserved INTEGER NOT NULL DEFAULT 0,
    seats_general  INTEGER NOT NULL DEFAULT 0,
    lottery        INTEGER NOT NULL DEFAULT 0
  );
  -- adminCourses order, so a page walks the busiest courses and stops instead of sorting them all.
  -- The expressions must stay identical to COUNT_EXPR, or SQLite will not use them.
  CREATE INDEX IF NOT EXISTS idx_counts_fcfs ON course_counts(seats_reserved + seats_general DESC, course_id);
  CREATE INDEX IF NOT EXISTS idx_counts_lottery ON course_counts(lottery DESC, course_id);`;

type Total = 'total_seats' | 'total_lottery' | 'total_submitted' | 'lottery_courses';

function bump(sql: Sql, key: Total, delta: number): void {
    sql.all(
        `INSERT INTO meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + ?2 AS TEXT)`,
        key,
        String(delta),
    );
}

function readTotal(sql: Sql, key: Total): number {
    return Number(sql.all<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)[0]?.value ?? 0) || 0;
}

type CountColumn = 'seats_reserved' | 'seats_general' | 'lottery';

/** Returns the column's value after the change. */
function bumpCourse(sql: Sql, courseId: string, column: CountColumn, delta: number): number {
    sql.all(
        `INSERT INTO course_counts (course_id, ${column}) VALUES (?1, MAX(0, ?2))
         ON CONFLICT(course_id) DO UPDATE SET ${column} = MAX(0, ${column} + ?2)`,
        courseId,
        delta,
    );
    return sql.all<{ n: number }>(`SELECT ${column} AS n FROM course_counts WHERE course_id = ?`, courseId)[0]!.n;
}

/**
 * Rebuilds every counter from the base tables. Scans them all, so it runs once (when the counters were never built)
 * and in tests that seed rows directly.
 */
export function rebuildCounts(sql: Sql): void {
    sql.script(`
      DELETE FROM course_counts;
      INSERT INTO course_counts (course_id, seats_reserved, seats_general, lottery)
        SELECT course_id, SUM(r), SUM(g), SUM(l) FROM (
          SELECT course_id, pool = 'reserved' AS r, pool = 'general' AS g, 0 AS l FROM seats
          UNION ALL
          SELECT course_id, 0, 0, 1 FROM lottery_entries
        ) GROUP BY course_id;`);
    const set = (key: Total, query: string) =>
        sql.all(`INSERT OR REPLACE INTO meta (key, value) VALUES (?, CAST((${query}) AS TEXT))`, key);
    set('total_seats', 'SELECT COUNT(*) FROM seats');
    set('total_lottery', 'SELECT COUNT(*) FROM lottery_entries');
    set('total_submitted', 'SELECT COUNT(*) FROM submissions');
    set('lottery_courses', 'SELECT COUNT(*) FROM course_counts WHERE lottery > 0');
    sql.all(`INSERT OR REPLACE INTO meta (key, value) VALUES ('counts_built', '1')`);
}

/** Builds the counters the first time a DO starts with this code; afterwards a one-row read. */
export function ensureCounts(sql: Sql): void {
    if (sql.all(`SELECT 1 FROM meta WHERE key = 'counts_built'`).length === 0) rebuildCounts(sql);
}

export function addSeat(sql: Sql, w: { courseId: string; userId: string; pool: Pool; ts: number; requestId: string; decidedAt: number }): void {
    sql.all(
        'INSERT INTO seats (course_id, user_id, pool, ts, request_id, decided_at) VALUES (?, ?, ?, ?, ?, ?)',
        w.courseId, w.userId, w.pool, w.ts, w.requestId, w.decidedAt,
    );
    bumpCourse(sql, w.courseId, w.pool === 'reserved' ? 'seats_reserved' : 'seats_general', 1);
    bump(sql, 'total_seats', 1);
}

export function dropSeat(sql: Sql, courseId: string, userId: string): void {
    const pool = sql.all<{ pool: Pool }>('SELECT pool FROM seats WHERE course_id = ? AND user_id = ?', courseId, userId)[0]?.pool;
    if (!pool) return;
    sql.all('DELETE FROM seats WHERE course_id = ? AND user_id = ?', courseId, userId);
    bumpCourse(sql, courseId, pool === 'reserved' ? 'seats_reserved' : 'seats_general', -1);
    bump(sql, 'total_seats', -1);
}

export function addLottery(sql: Sql, w: { courseId: string; userId: string; ts: number; requestId: string }): void {
    sql.all('INSERT INTO lottery_entries (course_id, user_id, ts, request_id) VALUES (?, ?, ?, ?)', w.courseId, w.userId, w.ts, w.requestId);
    if (bumpCourse(sql, w.courseId, 'lottery', 1) === 1) bump(sql, 'lottery_courses', 1);
    bump(sql, 'total_lottery', 1);
}

export function dropLottery(sql: Sql, courseId: string, userId: string): void {
    if (sql.all('SELECT 1 FROM lottery_entries WHERE course_id = ? AND user_id = ?', courseId, userId).length === 0) return;
    sql.all('DELETE FROM lottery_entries WHERE course_id = ? AND user_id = ?', courseId, userId);
    if (bumpCourse(sql, courseId, 'lottery', -1) === 0) bump(sql, 'lottery_courses', -1);
    bump(sql, 'total_lottery', -1);
}

export interface CourseCounts {
    seatsReserved: number;
    seatsGeneral: number;
    lottery: number;
}

/** One-row read; a course nobody has touched counts 0. */
export function courseCounts(sql: Sql, courseId: string): CourseCounts {
    const r = sql.all<{ r: number; g: number; l: number }>(
        'SELECT seats_reserved AS r, seats_general AS g, lottery AS l FROM course_counts WHERE course_id = ?',
        courseId,
    )[0];
    return { seatsReserved: r?.r ?? 0, seatsGeneral: r?.g ?? 0, lottery: r?.l ?? 0 };
}

export const DEFAULT_COOLDOWN_MS = 10 * 60_000;
export const MAX_COOLDOWN_MS = 120 * 60_000;

export function getCooldown(sql: Sql): number {
    const row = sql.all<{ value: string }>(`SELECT value FROM meta WHERE key = 'cooldown_ms'`)[0];
    const ms = Number(row?.value);
    return row && Number.isInteger(ms) && ms >= 0 ? ms : DEFAULT_COOLDOWN_MS;
}

export function setCooldown(sql: Sql, ms: number): void {
    if (!Number.isInteger(ms) || ms < 0 || ms > MAX_COOLDOWN_MS) throw new Error(`cooldown must be 0..${MAX_COOLDOWN_MS} ms`);
    sql.all(`INSERT OR REPLACE INTO meta (key, value) VALUES ('cooldown_ms', ?)`, String(ms));
}

export function lastSubmitAt(sql: Sql, userId: string): number | null {
    return sql.all<{ at: number }>('SELECT last_submit_at AS at FROM submissions WHERE user_id = ?', userId)[0]?.at ?? null;
}

/** When the user may submit again, counting from the last accepted submission; null when free now. */
export function cooldownUntil(sql: Sql, userId: string, now: number): number | null {
    const last = lastSubmitAt(sql, userId);
    const until = last === null ? null : last + getCooldown(sql);
    return until !== null && until > now ? until : null;
}

/**
 * Checked as a submission arrives, before it enters the buffer. Not-open phases pass through (they answer not_open
 * and never count). `pendingSince` is the arrival of this user's submission still waiting in the buffer, if any: it
 * will be accepted, so a second one behind it is already within the cooldown.
 */
export function admit(sql: Sql, phase: EnrollPhase, userId: string, now: number, pendingSince: number | null): { cooldownUntil: number } | null {
    if (!isOpenPhase(phase)) return null;
    const cooldown = getCooldown(sql);
    if (cooldown === 0) return null;
    if (pendingSince !== null) return { cooldownUntil: pendingSince + cooldown };
    const until = cooldownUntil(sql, userId, now);
    return until === null ? null : { cooldownUntil: until };
}

/** Only a submission decided in an open phase starts the cooldown. */
export function recordSubmission(sql: Sql, phase: EnrollPhase, userId: string, requestId: string, at: number): void {
    if (!isOpenPhase(phase)) return;
    const isNew = lastSubmitAt(sql, userId) === null;
    sql.all('INSERT OR REPLACE INTO submissions (user_id, last_submit_at, last_request_id) VALUES (?, ?, ?)', userId, at, requestId);
    if (isNew) bump(sql, 'total_submitted', 1);
}

/** Everything this user holds: seats first, then lottery entries. */
export function getHoldings(sql: Sql, userId: string): Holding[] {
    return sql
        .all<{ course_id: string; kind: Holding['kind'] }>(
            `SELECT course_id, 'seat' AS kind FROM seats WHERE user_id = ?1
             UNION ALL
             SELECT course_id, 'lottery' AS kind FROM lottery_entries WHERE user_id = ?1`,
            userId,
        )
        .map((r) => ({ courseId: r.course_id, kind: r.kind }));
}

/**
 * Deletes lottery entries of courses that phase 1 now serves first come (left over from before a rule change, e.g.
 * 共同 used to be a lottery). Idempotent; returns how many rows went.
 */
export function purgeStaleLottery(sql: Sql): number {
    const fcfs = (Object.entries(STRATEGY.phase1) as [Category, string][]).filter(([, s]) => s === 'fcfs').map(([c]) => c);
    if (fcfs.length === 0) return 0;
    // The counters say which fcfs courses still hold entries, so only those courses are touched.
    const stale = sql.all<{ course_id: string; n: number }>(
        `SELECT n.course_id, n.lottery AS n FROM course_counts n JOIN course_caps c ON c.course_id = n.course_id
         WHERE n.lottery > 0 AND c.category IN (${fcfs.map(() => '?').join(', ')})`,
        ...fcfs,
    );
    let total = 0;
    for (const { course_id, n } of stale) {
        sql.all('DELETE FROM lottery_entries WHERE course_id = ?', course_id);
        sql.all('UPDATE course_counts SET lottery = 0 WHERE course_id = ?', course_id);
        bump(sql, 'total_lottery', -n);
        bump(sql, 'lottery_courses', -1);
        total += n;
    }
    return total;
}

export const LOTTERY_PAGE_DEFAULT = 500;
export const LOTTERY_PAGE_MAX = 1000;

export interface LotteryCursor {
    courseId: string;
    userId: string;
}

/**
 * Every lottery entry, for the draw, ordered by course then user. Keyset paging: pass the previous page's
 * `next` as `after`; an OFFSET would rescan every skipped row on each page.
 */
export function listLotteryEntries(
    sql: Sql,
    opts: { after?: LotteryCursor | null; limit?: number } = {},
): { items: LotteryCursor[]; total: number; limit: number; next: LotteryCursor | null } {
    const { limit } = page({ limit: opts.limit }, LOTTERY_PAGE_DEFAULT, LOTTERY_PAGE_MAX);
    const after = opts.after;
    const rows = after
        ? sql.all<{ course_id: string; user_id: string }>(
              `SELECT course_id, user_id FROM lottery_entries WHERE (course_id, user_id) > (?, ?)
               ORDER BY course_id, user_id LIMIT ?`,
              after.courseId,
              after.userId,
              limit,
          )
        : sql.all<{ course_id: string; user_id: string }>('SELECT course_id, user_id FROM lottery_entries ORDER BY course_id, user_id LIMIT ?', limit);
    const items = rows.map((r) => ({ courseId: r.course_id, userId: r.user_id }));
    const next = items.length === limit ? items[items.length - 1]! : null;
    return { items, total: readTotal(sql, 'total_lottery'), limit, next };
}

export interface AdminLoad {
    /** Submissions waiting in the sliding window right now. */
    queued: number;
    accepted1m: number;
    accepted5m: number;
    cooldownRejected5m: number;
    /** Mean time from arrival to decision over the last 5 minutes (includes the window); null when none. */
    avgDecideMs5m: number | null;
}

const MINUTE = 60_000;

/** In-memory counters for the admin console; they reset whenever the DO restarts. */
export class LoadMeter {
    private accepted: { at: number; ms: number }[] = [];
    private rejected: number[] = [];

    accept(arrivedAt: number, decidedAt: number): void {
        this.accepted.push({ at: decidedAt, ms: decidedAt - arrivedAt });
        this.prune(decidedAt);
    }

    reject(at: number): void {
        this.rejected.push(at);
        this.prune(at);
    }

    read(now: number, queued: number): AdminLoad {
        this.prune(now);
        const last5 = this.accepted;
        return {
            queued,
            accepted1m: last5.filter((a) => a.at > now - MINUTE).length,
            accepted5m: last5.length,
            cooldownRejected5m: this.rejected.length,
            avgDecideMs5m: last5.length ? Math.round(last5.reduce((sum, a) => sum + a.ms, 0) / last5.length) : null,
        };
    }

    /** Entries arrive in time order, so everything stale sits at the front. */
    private prune(now: number): void {
        const cutoff = now - 5 * MINUTE;
        const a = this.accepted.findIndex((x) => x.at > cutoff);
        this.accepted = a === -1 ? [] : this.accepted.slice(a);
        const r = this.rejected.findIndex((t) => t > cutoff);
        this.rejected = r === -1 ? [] : this.rejected.slice(r);
    }
}

export const ADMIN_PAGE_DEFAULT = 50;
export const ADMIN_PAGE_MAX = 200;

export interface PageOpts {
    offset?: number;
    limit?: number;
}

export interface Page<T> {
    items: T[];
    total: number;
    offset: number;
    limit: number;
}

function page(opts: PageOpts = {}, fallback = ADMIN_PAGE_DEFAULT, max = ADMIN_PAGE_MAX): { offset: number; limit: number } {
    const int = (v: unknown, dflt: number) => (typeof v === 'number' && Number.isInteger(v) ? v : dflt);
    return {
        offset: Math.max(0, int(opts.offset, 0)),
        limit: Math.min(max, Math.max(1, int(opts.limit, fallback))),
    };
}

export type RosterKind = 'fcfs' | 'lottery';
// Table names cannot be bound as parameters; they only ever come from this map.
const ROSTER_TABLE: Record<RosterKind, 'seats' | 'lottery_entries'> = { fcfs: 'seats', lottery: 'lottery_entries' };

export interface StoreTotals {
    submittedUsers: number;
    seats: number;
    lotteryEntries: number;
    /** Courses with at least one lottery entry. */
    lotteryCourses: number;
}

/** The stored half of the admin overview; the DO adds the in-memory load. */
export function adminOverview(sql: Sql): StoreTotals {
    return {
        submittedUsers: readTotal(sql, 'total_submitted'),
        seats: readTotal(sql, 'total_seats'),
        lotteryEntries: readTotal(sql, 'total_lottery'),
        lotteryCourses: readTotal(sql, 'lottery_courses'),
    };
}

// Column expressions only ever come from this map; idx_counts_fcfs / idx_counts_lottery index them verbatim.
const COUNT_EXPR: Record<RosterKind, string> = { fcfs: 'n.seats_reserved + n.seats_general', lottery: 'n.lottery' };

/** Categories phase 1 serves with this strategy: a course's kind is its category's rule, not the table it sits in. */
const categoriesOf = (kind: RosterKind) =>
    (Object.entries(STRATEGY.phase1) as [Category, string][]).filter(([, s]) => s === kind).map(([c]) => c);

/**
 * One page of courses of this kind with at least one holder, busiest first. Reads only the counters joined to the
 * course categories, and one row past the page to tell whether more follow, so it never counts them all.
 */
export function adminCourses(
    sql: Sql,
    opts: PageOpts & { kind: RosterKind },
): { items: { courseId: string; count: number }[]; offset: number; limit: number; hasMore: boolean } {
    const expr = COUNT_EXPR[opts.kind];
    if (!expr) throw new Error(`kind must be fcfs or lottery`);
    const { offset, limit } = page(opts);
    const cats = categoriesOf(opts.kind);
    const rows = sql.all<{ course_id: string; n: number }>(
        `SELECT n.course_id, ${expr} AS n FROM course_counts n JOIN course_caps c ON c.course_id = n.course_id
         WHERE ${expr} > 0 AND c.category IN (${cats.map(() => '?').join(', ')})
         ORDER BY ${expr} DESC, n.course_id LIMIT ? OFFSET ?`,
        ...cats,
        limit + 1,
        offset,
    );
    return {
        items: rows.slice(0, limit).map((r) => ({ courseId: r.course_id, count: r.n })),
        offset,
        limit,
        hasMore: rows.length > limit,
    };
}

export interface RosterEntry {
    userId: string;
    /** fcfs only. */
    pool?: Pool;
    ts: number;
}

/**
 * Who holds a course, in the order they were served, one keyset page at a time: pass the previous page's `next` as
 * `after`. Without `kind`, a course with any seat shows its seats, otherwise its lottery pool. `total` is the counter.
 */
export function adminRoster(
    sql: Sql,
    courseId: string,
    opts: { kind?: RosterKind; after?: string | null; limit?: number } = {},
): { kind: RosterKind; items: RosterEntry[]; total: number; limit: number; next: string | null } {
    const { limit } = page({ limit: opts.limit });
    const counts = courseCounts(sql, courseId);
    const seatCount = counts.seatsReserved + counts.seatsGeneral;
    const kind: RosterKind = opts.kind ?? (seatCount > 0 ? 'fcfs' : 'lottery');
    const table = ROSTER_TABLE[kind];
    if (!table) throw new Error(`kind must be fcfs or lottery`);
    const after = parseRosterCursor(opts.after);
    const rows = sql.all<{ user_id: string; pool?: Pool; ts: number; request_id: string }>(
        `SELECT user_id, ${kind === 'fcfs' ? 'pool, ' : ''}ts, request_id FROM ${table}
         WHERE course_id = ? ${after ? 'AND (ts, request_id, user_id) > (?, ?, ?)' : ''}
         ORDER BY ts, request_id, user_id LIMIT ?`,
        courseId,
        ...(after ? [after.ts, after.requestId, after.userId] : []),
        limit,
    );
    const items = rows.map((r) => (r.pool ? { userId: r.user_id, pool: r.pool, ts: r.ts } : { userId: r.user_id, ts: r.ts }));
    const last = rows[rows.length - 1];
    const next = rows.length === limit && last ? JSON.stringify([last.ts, last.request_id, last.user_id]) : null;
    return { kind, items, total: kind === 'fcfs' ? seatCount : counts.lottery, limit, next };
}

/** The cursor is the server's own `next`; anything else starts from the top. */
function parseRosterCursor(v: string | null | undefined): { ts: number; requestId: string; userId: string } | null {
    if (!v) return null;
    try {
        const [ts, requestId, userId] = JSON.parse(v) as unknown[];
        return typeof ts === 'number' && typeof requestId === 'string' && typeof userId === 'string' ? { ts, requestId, userId } : null;
    } catch {
        return null;
    }
}

export function adminStudent(sql: Sql, userId: string): { holdings: Holding[]; lastSubmitAt: number | null } {
    return { holdings: getHoldings(sql, userId), lastSubmitAt: lastSubmitAt(sql, userId) };
}
