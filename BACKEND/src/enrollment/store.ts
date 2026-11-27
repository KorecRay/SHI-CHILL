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
  CREATE INDEX IF NOT EXISTS idx_lottery_user ON lottery_entries(user_id);`;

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
    sql.all('INSERT OR REPLACE INTO submissions (user_id, last_submit_at, last_request_id) VALUES (?, ?, ?)', userId, at, requestId);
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
    const stale = `course_id IN (SELECT course_id FROM course_caps WHERE category IN (${fcfs.map(() => '?').join(', ')}))`;
    const n = sql.all<{ n: number }>(`SELECT COUNT(*) AS n FROM lottery_entries WHERE ${stale}`, ...fcfs)[0]!.n;
    if (n > 0) sql.all(`DELETE FROM lottery_entries WHERE ${stale}`, ...fcfs);
    return n;
}

export const LOTTERY_PAGE_DEFAULT = 500;
export const LOTTERY_PAGE_MAX = 1000;

/** Every lottery entry, for the draw: ordered by course then user so pages are stable. */
export function listLotteryEntries(sql: Sql, opts: PageOpts = {}): Page<{ courseId: string; userId: string }> {
    const { offset, limit } = page(opts, LOTTERY_PAGE_DEFAULT, LOTTERY_PAGE_MAX);
    const total = sql.all<{ n: number }>('SELECT COUNT(*) AS n FROM lottery_entries')[0]!.n;
    const items = sql
        .all<{ course_id: string; user_id: string }>('SELECT course_id, user_id FROM lottery_entries ORDER BY course_id, user_id LIMIT ? OFFSET ?', limit, offset)
        .map((r) => ({ courseId: r.course_id, userId: r.user_id }));
    return { items, total, offset, limit };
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
    return sql.all<StoreTotals>(
        `SELECT (SELECT COUNT(*) FROM submissions) AS submittedUsers,
                (SELECT COUNT(*) FROM seats) AS seats,
                (SELECT COUNT(*) FROM lottery_entries) AS lotteryEntries,
                (SELECT COUNT(DISTINCT course_id) FROM lottery_entries) AS lotteryCourses`,
    )[0]!;
}

export function adminCourses(sql: Sql, opts: PageOpts & { kind: RosterKind }): Page<{ courseId: string; count: number }> {
    const table = ROSTER_TABLE[opts.kind];
    if (!table) throw new Error(`kind must be fcfs or lottery`);
    const { offset, limit } = page(opts);
    const total = sql.all<{ n: number }>(`SELECT COUNT(DISTINCT course_id) AS n FROM ${table}`)[0]!.n;
    const items = sql
        .all<{ course_id: string; n: number }>(
            `SELECT course_id, COUNT(*) AS n FROM ${table} GROUP BY course_id ORDER BY n DESC, course_id LIMIT ? OFFSET ?`,
            limit,
            offset,
        )
        .map((r) => ({ courseId: r.course_id, count: r.n }));
    return { items, total, offset, limit };
}

export interface RosterEntry {
    userId: string;
    /** fcfs only. */
    pool?: Pool;
    ts: number;
}

/**
 * Who holds a course, in the order they were served. Without `kind`, a course with any seat shows its seats,
 * otherwise its lottery pool.
 */
export function adminRoster(sql: Sql, courseId: string, opts: PageOpts & { kind?: RosterKind } = {}): Page<RosterEntry> & { kind: RosterKind } {
    const { offset, limit } = page(opts);
    const count = (t: string) => sql.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE course_id = ?`, courseId)[0]!.n;
    const kind: RosterKind = opts.kind ?? (count('seats') > 0 ? 'fcfs' : 'lottery');
    const table = ROSTER_TABLE[kind];
    if (!table) throw new Error(`kind must be fcfs or lottery`);
    const items = sql
        .all<{ user_id: string; pool?: Pool; ts: number }>(
            `SELECT user_id, ${kind === 'fcfs' ? 'pool, ' : ''}ts FROM ${table} WHERE course_id = ?
             ORDER BY ts, request_id, user_id LIMIT ? OFFSET ?`,
            courseId,
            limit,
            offset,
        )
        .map((r) => (r.pool ? { userId: r.user_id, pool: r.pool, ts: r.ts } : { userId: r.user_id, ts: r.ts }));
    return { kind, items, total: count(table), offset, limit };
}

export function adminStudent(sql: Sql, userId: string): { holdings: Holding[]; lastSubmitAt: number | null } {
    return { holdings: getHoldings(sql, userId), lastSubmitAt: lastSubmitAt(sql, userId) };
}
