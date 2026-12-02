import { DurableObject } from 'cloudflare:workers';
import { allocate, type CourseLedger, type Pending, type Pool, takeReady, type Write } from './enrollment/allocate';
import {
    type CourseOutcome,
    type CourseResult,
    type EnrollPhase,
    type EnrollStatus,
    type Holding,
    isOpenPhase,
    parseCategory,
    parsePhase,
    strategyFor,
    type Submission,
    type SubmitResult,
} from './enrollment/rules';
import {
    admit,
    adminCourses,
    adminOverview,
    adminRoster,
    adminStudent,
    cooldownUntil,
    ENROLLMENT_SCHEMA,
    getCooldown,
    getHoldings,
    listLotteryEntries,
    LoadMeter,
    type PageOpts,
    purgeStaleLottery,
    recordSubmission,
    type RosterKind,
    setCooldown,
    type Sql,
} from './enrollment/store';
import type { Env } from './env';

interface Waiting extends Pending {
    resolve: (r: CourseResult[]) => void;
    reject: (e: unknown) => void;
}

type LedgerRow = {
    category: string;
    capacity: number;
    reserved: number;
    taken_reserved: number;
    taken_general: number;
    my_seat: Pool | null;
    my_lottery: number;
    my_full: number;
};

export interface CourseSeats {
    courseId: string;
    /** Seats taken in this DO (pre-enrolled students are not here). */
    seats: number;
    lotteryEntries: number;
}

/**
 * One instance per semester (name = semester). Every submission of that semester queues here, is ordered by the
 * Worker's timestamp in a sliding window, then decided synchronously, so seats can never be oversold.
 */
export class EnrollmentDO extends DurableObject<Env> {
    private sql: SqlStorage;
    private store: Sql;
    private buffer: Waiting[] = [];
    private timer: ReturnType<typeof setTimeout> | null = null;
    private load = new LoadMeter();

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        this.sql = ctx.storage.sql;
        this.store = {
            all: <T>(query: string, ...params: (string | number | null)[]) => this.sql.exec(query, ...params).toArray() as T[],
            script: (sql: string) => void this.sql.exec(sql),
        };
        this.store.script(ENROLLMENT_SCHEMA);
    }

    getPhase(): EnrollPhase {
        const row = this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = 'phase'`).toArray()[0];
        return parsePhase(row?.value) ?? 'closed';
    }

    /** Also clears lottery entries left on courses that phase 1 now serves first come; returns how many went. */
    setPhase(phase: EnrollPhase): number {
        if (!parsePhase(phase)) throw new Error(`Unknown phase: ${String(phase)}`);
        return this.ctx.storage.transactionSync(() => {
            this.sql.exec(`INSERT OR REPLACE INTO meta (key, value) VALUES ('phase', ?)`, phase);
            this.sql.exec(`INSERT OR REPLACE INTO meta (key, value) VALUES ('phase_updated_at', ?)`, String(Date.now()));
            return purgeStaleLottery(this.store);
        });
    }

    getCooldown(): number {
        return getCooldown(this.store);
    }

    setCooldown(ms: number): void {
        setCooldown(this.store, ms);
    }

    /**
     * Resolves once this submission's turn comes; results follow s.courses' order. A user still cooling down is
     * answered at once with cooldownUntil and never enters the buffer.
     */
    submit(s: Submission): Promise<SubmitResult> {
        const now = Date.now();
        const pending = this.buffer.find((w) => w.submission.userId === s.userId);
        const blocked = admit(this.store, this.getPhase(), s.userId, now, pending?.arrivedAt ?? null);
        if (blocked) {
            this.load.reject(now);
            return Promise.resolve(blocked);
        }
        return new Promise((resolve, reject) => {
            this.buffer.push({ submission: s, arrivedAt: now, resolve, reject });
            this.drain();
        });
    }

    /** Live counts per course; courses nobody has submitted yet count 0. No user involved, so it is public data. */
    getSeats(courseIds: string[]): CourseSeats[] {
        return courseIds.map((courseId) => this.seatCounts(courseId));
    }

    getStatus(userId: string, courseIds: string[]): EnrollStatus {
        const phase = this.getPhase();
        return {
            phase,
            cooldownUntil: cooldownUntil(this.store, userId, Date.now()),
            courses: courseIds.map((courseId) => {
                const { seats, lotteryEntries } = this.seatCounts(courseId);
                const row = this.ledgerRow(courseId, userId);
                if (!row) return { courseId, taken: 0, outcome: null };
                const category = parseCategory(row.category);
                const lottery = isOpenPhase(phase) && category ? strategyFor(phase, category) === 'lottery' : seats === 0;
                const outcome: CourseOutcome | null = row.my_seat
                    ? 'enrolled'
                    : row.my_lottery
                      ? 'lottery_registered'
                      : row.my_full
                        ? 'full'
                        : null;
                return { courseId, taken: lottery ? lotteryEntries : seats, outcome };
            }),
        };
    }

    /** Everything this user holds: seats first, then lottery entries. */
    getHoldings(userId: string): Holding[] {
        return getHoldings(this.store, userId);
    }

    /** First-come seats of many users in one call: one RPC per entrant would blow the Worker's subrequest limit. */
    getSeatsOf(userIds: string[]): Record<string, string[]> {
        return Object.fromEntries(
            userIds.map((u) => [u, getHoldings(this.store, u).filter((h) => h.kind === 'seat').map((h) => h.courseId)]),
        );
    }

    adminOverview() {
        return { ...adminOverview(this.store), load: this.adminLoad() };
    }

    /** In memory: resets when the DO restarts. */
    adminLoad() {
        return this.load.read(Date.now(), this.buffer.length);
    }

    listLotteryEntries(opts: PageOpts = {}) {
        return listLotteryEntries(this.store, opts);
    }

    adminCourses(opts: PageOpts & { kind: RosterKind }) {
        return adminCourses(this.store, opts);
    }

    adminRoster(courseId: string, opts: PageOpts & { kind?: RosterKind } = {}) {
        return adminRoster(this.store, courseId, opts);
    }

    adminStudent(userId: string) {
        return adminStudent(this.store, userId);
    }

    private seatCounts(courseId: string): CourseSeats {
        const row = this.sql
            .exec<{ seats: number; lottery_entries: number }>(
                `SELECT (SELECT COUNT(*) FROM seats WHERE course_id = ?1) AS seats,
                        (SELECT COUNT(*) FROM lottery_entries WHERE course_id = ?1) AS lottery_entries`,
                courseId,
            )
            .one();
        return { courseId, seats: row.seats, lotteryEntries: row.lottery_entries };
    }

    private drain(): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        const { ready, rest, wakeAt } = takeReady(this.buffer, Date.now());
        this.buffer = rest;
        for (const w of ready) {
            try {
                w.resolve(this.decide(w.submission));
                this.load.accept(w.arrivedAt, Date.now());
            } catch (e) {
                w.reject(e);
            }
        }
        if (wakeAt !== null) this.timer = setTimeout(() => this.drain(), Math.max(0, wakeAt - Date.now()));
    }

    /** Synchronous end to end, so no other submission can interleave between reading and writing seats. */
    private decide(s: Submission): CourseResult[] {
        const phase = this.getPhase();
        // allocate() reads capacity from the stored ledger, so refresh it first: every submission carries the latest
        // seats left after pre-enrolment. Seats already taken stay; a capacity below them just leaves the course full.
        for (const c of s.courses) this.upsertCaps(c.courseId, c.category, c.capacity, c.reservedSeats ?? 0);
        const ledgers = new Map<string, CourseLedger>();
        for (const { courseId } of s.courses) {
            const row = this.ledgerRow(courseId, s.userId);
            const category = row && parseCategory(row.category);
            if (!row || !category) continue;
            ledgers.set(courseId, {
                category,
                capacity: row.capacity,
                reservedSeats: row.reserved,
                takenReserved: row.taken_reserved,
                takenGeneral: row.taken_general,
                mySeat: row.my_seat,
                myLottery: row.my_lottery === 1,
            });
        }
        const now = Date.now();
        const { results, writes } = allocate(phase, s, ledgers, now, this.getHoldings(s.userId));
        this.ctx.storage.transactionSync(() => {
            writes.forEach((w) => this.write(w));
            recordSubmission(this.store, phase, s.userId, s.requestId, now);
        });
        return results;
    }

    private ledgerRow(courseId: string, userId: string): LedgerRow | undefined {
        return this.sql
            .exec<LedgerRow>(
                `SELECT c.category, c.capacity, c.reserved,
           (SELECT COUNT(*) FROM seats WHERE course_id = c.course_id AND pool = 'reserved') AS taken_reserved,
           (SELECT COUNT(*) FROM seats WHERE course_id = c.course_id AND pool = 'general')  AS taken_general,
           (SELECT pool FROM seats WHERE course_id = c.course_id AND user_id = ?1)           AS my_seat,
           EXISTS (SELECT 1 FROM lottery_entries WHERE course_id = c.course_id AND user_id = ?1) AS my_lottery,
           EXISTS (SELECT 1 FROM full_marks WHERE course_id = c.course_id AND user_id = ?1)  AS my_full
         FROM course_caps c WHERE c.course_id = ?2`,
                userId,
                courseId,
            )
            .toArray()[0];
    }

    private upsertCaps(courseId: string, category: string, capacity: number, reserved: number): void {
        this.sql.exec(
            `INSERT INTO course_caps (course_id, category, capacity, reserved) VALUES (?, ?, ?, ?)
             ON CONFLICT(course_id) DO UPDATE SET capacity = excluded.capacity, category = excluded.category, reserved = excluded.reserved`,
            courseId, category, capacity, reserved,
        );
    }

    private write(w: Write): void {
        switch (w.kind) {
            case 'course':
                this.upsertCaps(w.courseId, w.category, w.capacity, w.reservedSeats);
                return;
            case 'seat':
                this.sql.exec(
                    'INSERT INTO seats (course_id, user_id, pool, ts, request_id, decided_at) VALUES (?, ?, ?, ?, ?, ?)',
                    w.courseId, w.userId, w.pool, w.ts, w.requestId, w.decidedAt,
                );
                return;
            case 'lottery':
                this.sql.exec(
                    'INSERT INTO lottery_entries (course_id, user_id, ts, request_id) VALUES (?, ?, ?, ?)',
                    w.courseId, w.userId, w.ts, w.requestId,
                );
                return;
            case 'full':
                this.sql.exec('INSERT OR REPLACE INTO full_marks (course_id, user_id, ts) VALUES (?, ?, ?)', w.courseId, w.userId, w.ts);
                return;
            case 'drop_seat':
                this.sql.exec('DELETE FROM seats WHERE course_id = ? AND user_id = ?', w.courseId, w.userId);
                return;
            case 'drop_lottery':
                this.sql.exec('DELETE FROM lottery_entries WHERE course_id = ? AND user_id = ?', w.courseId, w.userId);
                return;
        }
    }
}
