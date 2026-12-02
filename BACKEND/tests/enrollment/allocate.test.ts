/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { allocate, type CourseLedger, type Pending, type Pool, takeReady, WINDOW_MS, type Write } from '../../src/enrollment/allocate.ts';
import type { Category, CourseOutcome, CourseResult, CourseRow, EnrollPhase, Holding, Submission } from '../../src/enrollment/rules.ts';

/** In-memory stand-in for the DO tables: builds ledgers the way the DO reads them and applies writes the way it stores them. */
class Book {
    courses = new Map<string, { category: Category; capacity: number; reservedSeats: number }>();
    seats = new Map<string, Map<string, Pool>>();
    lottery = new Map<string, Set<string>>();

    ledgers(s: Submission): Map<string, CourseLedger> {
        const out = new Map<string, CourseLedger>();
        for (const { courseId } of s.courses) {
            const c = this.courses.get(courseId);
            if (!c) continue;
            const seats = [...(this.seats.get(courseId) ?? new Map<string, Pool>()).entries()];
            out.set(courseId, {
                ...c,
                takenReserved: seats.filter(([, p]) => p === 'reserved').length,
                takenGeneral: seats.filter(([, p]) => p === 'general').length,
                mySeat: this.seats.get(courseId)?.get(s.userId) ?? null,
                myLottery: this.lottery.get(courseId)?.has(s.userId) ?? false,
            });
        }
        return out;
    }

    apply(writes: Write[]): void {
        for (const w of writes) {
            if (w.kind === 'course') this.courses.set(w.courseId, { category: w.category, capacity: w.capacity, reservedSeats: w.reservedSeats });
            if (w.kind === 'seat') {
                const m = this.seats.get(w.courseId) ?? new Map<string, Pool>();
                assert.ok(!m.has(w.userId), `${w.userId} never gets a second seat in ${w.courseId}`);
                this.seats.set(w.courseId, m.set(w.userId, w.pool));
            }
            if (w.kind === 'lottery') this.lottery.set(w.courseId, (this.lottery.get(w.courseId) ?? new Set()).add(w.userId));
            if (w.kind === 'drop_seat') this.seats.get(w.courseId)?.delete(w.userId);
            if (w.kind === 'drop_lottery') this.lottery.get(w.courseId)?.delete(w.userId);
        }
    }

    held(userId: string): Holding[] {
        return [
            ...[...this.seats].filter(([, m]) => m.has(userId)).map(([courseId]) => ({ courseId, kind: 'seat' as const })),
            ...[...this.lottery].filter(([, u]) => u.has(userId)).map(([courseId]) => ({ courseId, kind: 'lottery' as const })),
        ];
    }

    /** Like the DO: look up what the user holds, decide, then store. */
    sync(phase: EnrollPhase, s: Submission): CourseResult[] {
        const { results, writes } = allocate(phase, s, this.ledgers(s), s.ts, this.held(s.userId));
        this.apply(writes);
        const decided = results.filter((r) => r.outcome !== 'dropped');
        assert.deepEqual(decided.map((r) => r.courseId), s.courses.map((c) => c.courseId), 'results follow the submission order');
        return results;
    }

    submit(phase: EnrollPhase, s: Submission): CourseOutcome[] {
        return this.sync(phase, s)
            .filter((r) => r.outcome !== 'dropped')
            .map((r) => r.outcome);
    }

    taken(courseId: string): number {
        return this.seats.get(courseId)?.size ?? 0;
    }
}

const course = (courseId: string, category: Category, capacity: number, extra: Partial<CourseRow> = {}): CourseRow => ({
    courseId,
    name: courseId,
    category,
    department: '資工系（學）',
    capacity,
    ...extra,
});

let seq = 0;
const sub = (userId: string, ts: number, courses: CourseRow[], majorDept = '外系'): Submission => ({
    requestId: `r${String(++seq).padStart(4, '0')}`,
    userId,
    majorDept,
    ts,
    courses,
});

describe('allocate', () => {
    it('capacity 2, three submissions: the two earliest by ts are enrolled, the third is full', () => {
        const book = new Book();
        const cs = course('C1', '必修', 2);
        const buffer: Pending[] = [
            { submission: sub('u3', 30, [cs]), arrivedAt: 0 },
            { submission: sub('u1', 10, [cs]), arrivedAt: 1 },
            { submission: sub('u2', 20, [cs]), arrivedAt: 2 },
        ];
        const { ready } = takeReady(buffer, 2 + WINDOW_MS);
        const outcomes = Object.fromEntries(ready.map((p) => [p.submission.userId, book.submit('phase1', p.submission)[0]]));
        assert.deepEqual(outcomes, { u1: 'enrolled', u2: 'enrolled', u3: 'full' });
        assert.equal(book.taken('C1'), 2);
    });

    it('a submission arriving late but stamped earlier is served first', () => {
        const early = { submission: sub('late-arrival', 5, [course('C1', '必修', 1)]), arrivedAt: 50 };
        const late = { submission: sub('early-arrival', 10, [course('C1', '必修', 1)]), arrivedAt: 0 };

        const before = takeReady([late], WINDOW_MS);
        assert.deepEqual(before.ready, [late], 'alone, the earlier arrival is released after the window');

        const waiting = takeReady([late, early], WINDOW_MS);
        assert.deepEqual(waiting.ready, [], 'the front (smaller ts) has not waited the full window, so nothing behind it goes');
        assert.equal(waiting.wakeAt, 50 + WINDOW_MS);

        const { ready } = takeReady([late, early], 50 + WINDOW_MS);
        assert.deepEqual(ready.map((p) => p.submission.userId), ['late-arrival', 'early-arrival']);
        const book = new Book();
        assert.deepEqual(ready.map((p) => book.submit('phase1', p.submission)[0]), ['enrolled', 'full']);
    });

    it('the same user resubmitting gets already_enrolled and takes no extra seat', () => {
        const book = new Book();
        const cs = course('C1', '選修', 5);
        assert.deepEqual(book.submit('phase1', sub('u1', 1, [cs])), ['enrolled']);
        assert.deepEqual(book.submit('phase1', sub('u1', 2, [cs])), ['already_enrolled']);
        assert.deepEqual(book.submit('phase1', sub('u1', 3, [cs, cs])), ['already_enrolled', 'already_enrolled']);
        assert.equal(book.taken('C1'), 1);
    });

    it('reserved 1 + general 1: same dept takes the reserved seat, another dept the general one, the third is full', () => {
        const book = new Book();
        const cs = course('C1', '必修', 2, { reservedSeats: 1 });
        assert.deepEqual(book.submit('phase1', sub('own', 1, [cs], '資工系（學）')), ['enrolled']);
        assert.deepEqual(book.submit('phase1', sub('other', 2, [cs], '外系')), ['enrolled']);
        assert.deepEqual(book.submit('phase1', sub('third', 3, [cs], '外系')), ['full']);
        assert.deepEqual(Object.fromEntries(book.seats.get('C1') ?? []), { own: 'reserved', other: 'general' });

        const fresh = new Book();
        fresh.submit('phase1', sub('x1', 1, [cs], '外系'));
        assert.deepEqual(fresh.submit('phase1', sub('x2', 2, [cs], '外系')), ['full'], 'other depts cannot take the reserved seat');
        assert.deepEqual(fresh.submit('phase1', sub('own', 3, [cs], '資工系（學）')), ['enrolled'], 'it stays for the own dept');
    });

    it('phase 1 is first come for 必修, 選修 and 共同; 通識 and 體育 go to the lottery', () => {
        const book = new Book();
        const byCategory = (['必修', '選修', '共同', '通識', '體育'] as const).map((c) => course(`P-${c}`, c, 1));
        assert.deepEqual(book.submit('phase1', sub('first', 1, byCategory)), ['enrolled', 'enrolled', 'enrolled', 'lottery_registered', 'lottery_registered']);
        assert.deepEqual(book.submit('phase1', sub('second', 2, [byCategory[2]!])), ['full'], '共同 seats run out like any first-come course');
    });

    it('lottery has no limit, and resubmitting gives already_registered', () => {
        const book = new Book();
        const ge = course('G1', '通識', 1);
        for (let i = 0; i < 5; i += 1) assert.deepEqual(book.submit('phase1', sub(`u${i}`, i, [ge])), ['lottery_registered']);
        assert.deepEqual(book.submit('phase1', sub('u0', 9, [ge])), ['already_registered']);
        assert.equal(book.lottery.get('G1')?.size, 5);
        assert.equal(book.taken('G1'), 0, 'lottery takes no seat');
    });

    it('one submission can be full, enrolled and registered at once', () => {
        const book = new Book();
        const hot = course('HOT', '必修', 1);
        book.submit('phase1', sub('first', 1, [hot]));
        const mixed = [hot, course('OPEN', '選修', 10), course('PE', '體育', 30), course('ZERO', '選修', 0)];
        assert.deepEqual(book.submit('phase1', sub('me', 2, mixed)), ['full', 'enrolled', 'lottery_registered', 'full']);
    });

    it('closed: everything is not_open and nothing is written', () => {
        const s = sub('u1', 1, [course('C1', '必修', 5), course('G1', '通識', 5)]);
        const { results, writes } = allocate('closed', s, new Map(), 1);
        assert.deepEqual(results.map((r) => [r.outcome, r.strategy]), [['not_open', null], ['not_open', null]]);
        assert.deepEqual(writes, []);
    });

    it('phase2 makes every category first-come and ignores reserved seats', () => {
        const book = new Book();
        const ge = course('G1', '通識', 1);
        const req = course('C1', '必修', 1, { reservedSeats: 1 });
        assert.deepEqual(book.submit('phase2', sub('u1', 1, [ge, req])), ['enrolled', 'enrolled']);
        assert.deepEqual(book.submit('phase2', sub('u2', 2, [ge])), ['full']);
    });
});

describe('allocate: a submission syncs the schedule, dropping what is no longer in it', () => {
    const dropped = (rs: CourseResult[]) => rs.filter((r) => r.outcome === 'dropped').map((r) => [r.courseId, r.strategy]);

    it('enrolled, then an empty schedule: dropped, and the seat count goes down by one', () => {
        const book = new Book();
        const cs = course('C1', '必修', 5);
        book.submit('phase1', sub('a', 1, [cs]));
        book.submit('phase1', sub('b', 2, [cs]));
        assert.equal(book.taken('C1'), 2);
        assert.deepEqual(dropped(book.sync('phase1', sub('a', 3, []))), [['C1', 'fcfs']]);
        assert.equal(book.taken('C1'), 1);
        assert.deepEqual(book.held('a'), []);
    });

    it('capacity 1: A holds the seat, A drops it, a later B in the same window gets it', () => {
        const book = new Book();
        const cs = course('C1', '必修', 1);
        book.submit('phase1', sub('A', 1, [cs]));
        assert.deepEqual(book.submit('phase1', sub('B', 2, [cs])), ['full'], 'full while A holds it');

        const other = course('C2', '選修', 9);
        const window: Pending[] = [
            { submission: sub('B', 20, [cs]), arrivedAt: 0 },
            { submission: sub('A', 10, [other]), arrivedAt: 1 },
        ];
        const { ready } = takeReady(window, 1 + WINDOW_MS);
        assert.deepEqual(ready.map((p) => p.submission.userId), ['A', 'B'], 'A (ts 10) is served before B (ts 20)');
        const [a, b] = ready.map((p) => book.sync('phase1', p.submission));
        assert.deepEqual(dropped(a!), [['C1', 'fcfs']]);
        assert.deepEqual(b!.map((r) => r.outcome), ['enrolled'], 'the released seat goes to B');
        assert.deepEqual(Object.fromEntries(book.seats.get('C1') ?? []), { B: 'general' });
    });

    it('a lottery entry is dropped too', () => {
        const book = new Book();
        const ge = course('G1', '通識', 1);
        book.submit('phase1', sub('u', 1, [ge]));
        book.submit('phase1', sub('v', 2, [ge]));
        assert.deepEqual(dropped(book.sync('phase1', sub('u', 3, []))), [['G1', 'lottery']]);
        assert.deepEqual([...(book.lottery.get('G1') ?? [])], ['v']);
    });

    it('dropping twice: the second submission reports nothing and the seat count stays', () => {
        const book = new Book();
        const cs = course('C1', '必修', 5);
        book.submit('phase1', sub('a', 1, [cs]));
        book.submit('phase1', sub('b', 2, [cs]));
        book.sync('phase1', sub('a', 3, []));
        const second = allocate('phase1', sub('a', 4, []), new Map(), 4, book.held('a'));
        assert.deepEqual(second, { results: [], writes: [] });
        assert.equal(book.taken('C1'), 1);
    });

    it('closed: held courses are not dropped', () => {
        const book = new Book();
        const cs = course('C1', '必修', 5);
        book.submit('phase1', sub('a', 1, [cs]));
        const closed = book.sync('closed', sub('a', 2, []));
        assert.deepEqual(closed, []);
        assert.equal(book.taken('C1'), 1);
        assert.deepEqual(book.held('a'), [{ courseId: 'C1', kind: 'seat' }]);
    });
});

describe('allocate: a held kind that no longer matches the rule is swapped', () => {
    /** Puts the course and the user's old holding straight into the book, as if stored before the rule changed. */
    const legacy = (book: Book, c: CourseRow, holder: string, kind: 'seat' | 'lottery') => {
        book.courses.set(c.courseId, { category: c.category, capacity: c.capacity, reservedSeats: 0 });
        if (kind === 'seat') book.seats.set(c.courseId, new Map([[holder, 'general' as Pool]]));
        else book.lottery.set(c.courseId, new Set([holder]));
    };

    it('lottery entry on a course now first come: the entry goes and the user gets a seat', () => {
        const book = new Book();
        const zh = course('0332', '共同', 2);
        legacy(book, zh, 'u', 'lottery');
        const { results, writes } = allocate('phase1', sub('u', 1, [zh]), book.ledgers(sub('u', 1, [zh])), 1, book.held('u'));
        assert.deepEqual(writes.map((w) => w.kind), ['drop_lottery', 'seat']);
        assert.deepEqual(results.map((r) => [r.outcome, r.strategy]), [['enrolled', 'fcfs']], 'still in the schedule, so not reported as dropped');
        book.apply(writes);
        assert.deepEqual(book.held('u'), [{ courseId: '0332', kind: 'seat' }]);
    });

    it('lottery entry on a now first-come course that is full: the entry still goes, the answer is full', () => {
        const book = new Book();
        const zh = course('0333', '共同', 1);
        legacy(book, zh, 'u', 'lottery');
        book.submit('phase1', sub('x', 1, [zh]));
        assert.deepEqual(book.submit('phase1', sub('u', 2, [zh])), ['full']);
        assert.deepEqual(book.held('u'), []);
    });

    it('seat on a course now drawn by lottery: the seat is released and the user is registered instead', () => {
        const book = new Book();
        const ge = course('G1', '通識', 1);
        legacy(book, ge, 'u', 'seat');
        assert.equal(book.taken('G1'), 1);
        assert.deepEqual(book.submit('phase1', sub('u', 1, [ge])), ['lottery_registered']);
        assert.equal(book.taken('G1'), 0, 'the seat count goes down');
        assert.deepEqual(book.held('u'), [{ courseId: 'G1', kind: 'lottery' }]);
        assert.deepEqual(book.submit('phase1', sub('u', 2, [ge])), ['already_registered'], 'a resubmit changes nothing');
    });
});

describe('allocate: first-come seats may not overlap', () => {
    const mon12 = [{ day: 1, period: '1' }, { day: 1, period: '2' }];
    const mon2 = [{ day: 1, period: '2' }];
    const tue1 = [{ day: 2, period: '1' }];

    it('a later first-come course overlapping one taken earlier in the submission is a conflict and takes no seat', () => {
        const book = new Book();
        const a = course('A', '必修', 5, { slots: mon12 });
        const b = course('B', '選修', 5, { slots: mon2 });
        const c = course('C', '選修', 5, { slots: tue1 });
        assert.deepEqual(book.submit('phase1', sub('u', 1, [a, b, c])), ['enrolled', 'conflict', 'enrolled']);
        assert.equal(book.taken('B'), 0);
    });

    it('a seat already held counts even when it comes later in the list', () => {
        const book = new Book();
        const a = course('A', '必修', 5, { slots: mon12 });
        const b = course('B', '選修', 5, { slots: mon2 });
        book.submit('phase1', sub('u', 1, [a]));
        assert.deepEqual(book.submit('phase1', sub('u', 2, [b, a])), ['conflict', 'already_enrolled']);
        assert.deepEqual(book.held('u'), [{ courseId: 'A', kind: 'seat' }]);
    });

    it('lottery courses and courses without slots are never checked', () => {
        const book = new Book();
        const a = course('A', '必修', 5, { slots: mon12 });
        const ge = course('G', '通識', 5, { slots: mon2 });
        const bare = course('N', '選修', 5);
        assert.deepEqual(book.submit('phase1', sub('u', 1, [a, ge, bare])), ['enrolled', 'lottery_registered', 'enrolled']);
    });
});
