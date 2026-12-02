import { overlaps, type Slot, slotKey } from './rules';

/** Returns a uniformly random integer in [0, bound). */
export type Rng = (bound: number) => number;

export interface LotteryEntry {
    courseId: string;
    userId: string;
}

export interface LotteryOutcome extends LotteryEntry {
    won: boolean;
}

/** Unbiased: rejects the top sliver of the 32-bit range that would favour small values. */
export const cryptoRng: Rng = (bound) => {
    const limit = Math.floor(0x1_0000_0000 / bound) * bound;
    const buf = new Uint32Array(1);
    for (;;) {
        crypto.getRandomValues(buf);
        if (buf[0]! < limit) return buf[0]! % bound;
    }
};

/** Lottery seats are the course limit: pre-enrolled students never shrink a lottery course, so it is drawn only when oversubscribed. */
export const lotterySeats = (courses: Iterable<readonly [string, { capacity: number }]>): Map<string, number> =>
    new Map([...courses].map(([id, c]) => [id, c.capacity]));

/**
 * Draws every course on its own. A course with no more entries than seats lets everyone in; otherwise the entries
 * are shuffled and the first `seats` win. A course missing from `seats` has none. Results follow `entries`' order.
 */
export function drawLottery(entries: readonly LotteryEntry[], seats: ReadonlyMap<string, number>, rng: Rng = cryptoRng): LotteryOutcome[] {
    const byCourse = new Map<string, number[]>();
    entries.forEach((e, i) => {
        const list = byCourse.get(e.courseId);
        if (list) list.push(i);
        else byCourse.set(e.courseId, [i]);
    });

    const won = new Array<boolean>(entries.length).fill(false);
    for (const [courseId, idx] of byCourse) {
        const n = Math.max(0, Math.floor(seats.get(courseId) ?? 0));
        if (idx.length <= n) {
            idx.forEach((i) => (won[i] = true));
            continue;
        }
        // Partial Fisher-Yates: only the first n positions need settling.
        for (let k = 0; k < n; k += 1) {
            const j = k + rng(idx.length - k);
            [idx[k], idx[j]] = [idx[j]!, idx[k]!];
            won[idx[k]!] = true;
        }
    }
    return entries.map((e, i) => ({ courseId: e.courseId, userId: e.userId, won: won[i]! }));
}

export type LotteryReason = 'won' | 'lost' | 'conflict';

export interface PriorityDrawInput {
    entries: readonly LotteryEntry[];
    seats: ReadonlyMap<string, number>;
    slots: ReadonlyMap<string, readonly Slot[]>;
    category: ReadonlyMap<string, '體育' | '通識'>;
    /** First-come seats each user already holds, as periods. */
    held: ReadonlyMap<string, readonly Slot[]>;
}

/** Drawn first to last; a course without a known category goes after these. Same rank: by courseId. */
const PRIORITY = ['體育', '通識'] as const;

/**
 * Each course shuffles its entries into a waiting list. Courses are then filled by priority: walking down the list,
 * someone whose taken periods (first-come seats, then courses already won) overlap the course is marked conflict and
 * skipped, so the seat goes to the next one. Nobody ever wins two overlapping courses. Results follow `entries`' order.
 */
export function drawWithPriority(input: PriorityDrawInput, rng: Rng = cryptoRng): { courseId: string; userId: string; reason: LotteryReason }[] {
    const byCourse = new Map<string, number[]>();
    input.entries.forEach((e, i) => {
        const list = byCourse.get(e.courseId);
        if (list) list.push(i);
        else byCourse.set(e.courseId, [i]);
    });

    const taken = new Map<string, Set<string>>();
    const takenBy = (userId: string) => {
        let set = taken.get(userId);
        if (!set) taken.set(userId, (set = new Set((input.held.get(userId) ?? []).map(slotKey))));
        return set;
    };

    const rank = (courseId: string) => {
        const r = PRIORITY.indexOf(input.category.get(courseId)!);
        return r === -1 ? PRIORITY.length : r;
    };
    const order = [...byCourse.keys()].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));

    const reason = new Array<LotteryReason>(input.entries.length).fill('lost');
    for (const courseId of order) {
        const list = byCourse.get(courseId)!;
        // Full Fisher-Yates: the whole list is a waiting order, not just the first N.
        for (let k = list.length - 1; k > 0; k -= 1) {
            const j = rng(k + 1);
            [list[k], list[j]] = [list[j]!, list[k]!];
        }
        const courseSlots = input.slots.get(courseId) ?? [];
        let left = Math.max(0, Math.floor(input.seats.get(courseId) ?? 0));
        for (const i of list) {
            if (left === 0) break;
            const mine = takenBy(input.entries[i]!.userId);
            if (overlaps(courseSlots, mine)) {
                reason[i] = 'conflict';
                continue;
            }
            reason[i] = 'won';
            courseSlots.forEach((s) => mine.add(slotKey(s)));
            left -= 1;
        }
    }
    return input.entries.map((e, i) => ({ courseId: e.courseId, userId: e.userId, reason: reason[i]! }));
}
