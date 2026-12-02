import {
    type Category,
    type CourseResult,
    type CourseRow,
    type EnrollPhase,
    type Holding,
    isOpenPhase,
    overlaps,
    reservedSeats,
    slotKey,
    strategyFor,
    type Submission,
} from './rules';

/** How long the DO holds a submission so ones stamped earlier but arriving later can still go first. */
export const WINDOW_MS = 100;

export type Pool = 'reserved' | 'general';

/** What the DO knows about one course for the submitting user, loaded right before allocating. */
export interface CourseLedger {
    category: Category;
    /** Fixed the first time anyone submits the course. */
    capacity: number;
    reservedSeats: number;
    takenReserved: number;
    takenGeneral: number;
    mySeat: Pool | null;
    myLottery: boolean;
}

export type Write =
    | { kind: 'course'; courseId: string; category: Category; capacity: number; reservedSeats: number }
    | { kind: 'seat'; courseId: string; userId: string; pool: Pool; ts: number; requestId: string; decidedAt: number }
    | { kind: 'lottery'; courseId: string; userId: string; ts: number; requestId: string }
    | { kind: 'full'; courseId: string; userId: string; ts: number }
    | { kind: 'drop_seat'; courseId: string; userId: string }
    | { kind: 'drop_lottery'; courseId: string; userId: string };

export interface Allocation {
    results: CourseResult[];
    writes: Write[];
}

const freshLedger = (c: CourseRow): CourseLedger => ({
    category: c.category,
    capacity: c.capacity,
    reservedSeats: c.reservedSeats ?? 0,
    takenReserved: 0,
    takenGeneral: 0,
    mySeat: null,
    myLottery: false,
});

/**
 * A submission is the whole schedule: whatever the user holds that is no longer in it is dropped first, then every
 * course of the submission is decided in order. Courses are independent: one being full does not affect the rest.
 * `ledgers` holds what is already stored; a course missing from it is seen for the first time.
 * `held` is what this user holds right now. Phases that are not open (closed, lottery) drop nothing.
 */
export function allocate(
    phase: EnrollPhase,
    s: Submission,
    ledgers: ReadonlyMap<string, CourseLedger>,
    now: number,
    held: readonly Holding[] = [],
): Allocation {
    const results: CourseResult[] = [];
    const writes: Write[] = [];
    const working = new Map<string, CourseLedger>();

    if (isOpenPhase(phase)) {
        const kept = new Set(s.courses.map((c) => c.courseId));
        const dropped = new Map<string, Holding['kind']>();
        for (const h of held) {
            if (kept.has(h.courseId)) continue;
            writes.push({ kind: h.kind === 'seat' ? 'drop_seat' : 'drop_lottery', courseId: h.courseId, userId: s.userId });
            // A course held as both a seat and a lottery entry still reports once, as the seat.
            if (dropped.get(h.courseId) !== 'seat') dropped.set(h.courseId, h.kind);
        }
        for (const [courseId, kind] of dropped) {
            results.push({ courseId, name: '', strategy: kind === 'seat' ? 'fcfs' : 'lottery', outcome: 'dropped' });
        }
    }

    // Periods already covered by first-come seats the user keeps; seats taken below add theirs.
    const taken = new Set<string>();
    for (const c of s.courses) {
        if (strategyFor(phase, c.category) === 'fcfs' && ledgers.get(c.courseId)?.mySeat) c.slots?.forEach((x) => taken.add(slotKey(x)));
    }

    for (const course of s.courses) {
        const base = { courseId: course.courseId, name: course.name };
        const strategy = strategyFor(phase, course.category);
        if (strategy === null) {
            results.push({ ...base, strategy, outcome: 'not_open' });
            continue;
        }

        let ledger = working.get(course.courseId) ?? ledgers.get(course.courseId);
        if (!ledger) {
            ledger = freshLedger(course);
            writes.push({ kind: 'course', courseId: course.courseId, category: course.category, capacity: ledger.capacity, reservedSeats: ledger.reservedSeats });
        }
        ledger = { ...ledger };
        working.set(course.courseId, ledger);

        // The rule for this course changed since the user took it: release the old kind, then decide under the new one.
        if (strategy === 'fcfs' && ledger.myLottery) {
            ledger.myLottery = false;
            writes.push({ kind: 'drop_lottery', courseId: course.courseId, userId: s.userId });
        }
        if (strategy === 'lottery' && ledger.mySeat) {
            if (ledger.mySeat === 'reserved') ledger.takenReserved -= 1;
            else ledger.takenGeneral -= 1;
            ledger.mySeat = null;
            writes.push({ kind: 'drop_seat', courseId: course.courseId, userId: s.userId });
        }

        if (strategy === 'lottery') {
            if (ledger.myLottery) {
                results.push({ ...base, strategy, outcome: 'already_registered' });
            } else {
                ledger.myLottery = true;
                writes.push({ kind: 'lottery', courseId: course.courseId, userId: s.userId, ts: s.ts, requestId: s.requestId });
                results.push({ ...base, strategy, outcome: 'lottery_registered' });
            }
            continue;
        }

        if (ledger.mySeat) {
            results.push({ ...base, strategy, outcome: 'already_enrolled' });
            continue;
        }
        // Lottery courses may overlap anything; the draw settles that. Two first-come seats may not.
        if (overlaps(course.slots ?? [], taken)) {
            results.push({ ...base, strategy, outcome: 'conflict' });
            continue;
        }
        const pool = pickPool(phase, ledger, s.majorDept === course.department);
        if (!pool) {
            writes.push({ kind: 'full', courseId: course.courseId, userId: s.userId, ts: s.ts });
            results.push({ ...base, strategy, outcome: 'full' });
            continue;
        }
        ledger.mySeat = pool;
        course.slots?.forEach((x) => taken.add(slotKey(x)));
        if (pool === 'reserved') ledger.takenReserved += 1;
        else ledger.takenGeneral += 1;
        writes.push({ kind: 'seat', courseId: course.courseId, userId: s.userId, pool, ts: s.ts, requestId: s.requestId, decidedAt: now });
        results.push({ ...base, strategy, outcome: 'enrolled' });
    }
    return { results, writes };
}

function pickPool(phase: EnrollPhase, l: CourseLedger, sameDept: boolean): Pool | null {
    if (l.capacity <= 0) return null;
    const reserved = reservedSeats(phase, l.category, { capacity: l.capacity, reservedSeats: l.reservedSeats });
    if (sameDept && l.takenReserved < reserved) return 'reserved';
    // Reserved seats taken beyond what the current phase still reserves eat into the general pool.
    const generalFree = l.capacity - reserved - l.takenGeneral - Math.max(0, l.takenReserved - reserved);
    return generalFree > 0 ? 'general' : null;
}

export interface Pending {
    submission: Submission;
    arrivedAt: number;
}

export const serviceOrder = (a: Submission, b: Submission): number =>
    a.ts - b.ts || (a.requestId < b.requestId ? -1 : a.requestId > b.requestId ? 1 : 0);

/**
 * Sliding window: sort by (ts, requestId) and release from the front while the front has waited WINDOW_MS.
 * If the front has not waited long enough, everything behind it waits too; wakeAt is when to look again.
 */
export function takeReady<T extends Pending>(buffer: readonly T[], now: number): { ready: T[]; rest: T[]; wakeAt: number | null } {
    const sorted = [...buffer].sort((a, b) => serviceOrder(a.submission, b.submission));
    let i = 0;
    while (i < sorted.length && sorted[i]!.arrivedAt + WINDOW_MS <= now) i += 1;
    const rest = sorted.slice(i);
    return { ready: sorted.slice(0, i), rest, wakeAt: rest[0] ? rest[0].arrivedAt + WINDOW_MS : null };
}
