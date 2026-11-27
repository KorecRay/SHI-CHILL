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
