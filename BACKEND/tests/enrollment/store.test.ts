/// <reference types="node" />
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { allocate } from '../../src/enrollment/allocate.ts';
import type { Submission } from '../../src/enrollment/rules.ts';
import {
    addLottery,
    addSeat,
    admit,
    adminCourses,
    courseCounts,
    dropLottery,
    dropSeat,
    ensureCounts,
    rebuildCounts,
    adminOverview,
    adminRoster,
    adminStudent,
    cooldownUntil,
    DEFAULT_COOLDOWN_MS,
    ENROLLMENT_SCHEMA,
    getCooldown,
    lastSubmitAt,
    listLotteryEntries,
    LoadMeter,
    purgeStaleLottery,
    recordSubmission,
    setCooldown,
    type Sql,
} from '../../src/enrollment/store.ts';

function freshStore(): Sql {
    const db = new DatabaseSync(':memory:');
    const store: Sql = {
        // node:sqlite rows have a null prototype; copy them so deepStrictEqual compares values only.
        all: <T>(q: string, ...p: (string | number | null)[]) => db.prepare(q).all(...p).map((r) => ({ ...r })) as T[],
        script: (s) => db.exec(s),
    };
    store.script(ENROLLMENT_SCHEMA);
    return store;
}

const MIN = 60_000;

describe('cooldown', () => {
    it('defaults to 10 minutes and blocks a second submission until it runs out', () => {
        const store = freshStore();
        assert.equal(getCooldown(store), DEFAULT_COOLDOWN_MS);
        assert.equal(admit(store, 'phase1', 'u', 1000, null), null, 'first submission is admitted');
        recordSubmission(store, 'phase1', 'u', 'r1', 1000);
        assert.deepEqual(admit(store, 'phase1', 'u', 1000 + MIN, null), { cooldownUntil: 1000 + DEFAULT_COOLDOWN_MS });
        assert.equal(admit(store, 'phase1', 'u', 1000 + DEFAULT_COOLDOWN_MS, null), null, 'free again once it runs out');
        assert.equal(admit(store, 'phase1', 'other', 1000 + MIN, null), null, 'other users are not affected');
    });

    it('a second submission still waiting in the buffer counts as cooling down', () => {
        const store = freshStore();
        assert.deepEqual(admit(store, 'phase1', 'u', 50, 40), { cooldownUntil: 40 + DEFAULT_COOLDOWN_MS });
    });

    it('cooldown 0 never blocks', () => {
        const store = freshStore();
        setCooldown(store, 0);
        recordSubmission(store, 'phase1', 'u', 'r1', 1000);
        assert.equal(admit(store, 'phase1', 'u', 1001, null), null);
        assert.equal(admit(store, 'phase1', 'u', 1001, 1000), null, 'not even with one pending');
        assert.equal(cooldownUntil(store, 'u', 1001), null);
    });

    it('a blocked submission does not move the timestamp, and not-open phases never count', () => {
        const store = freshStore();
        setCooldown(store, 5 * MIN);
        recordSubmission(store, 'phase1', 'u', 'r1', 1000);
        assert.ok(admit(store, 'phase1', 'u', 2000, null), 'blocked');
        assert.equal(lastSubmitAt(store, 'u'), 1000, 'blocked submission left the timestamp alone');

        for (const phase of ['closed', 'lottery'] as const) {
            assert.equal(admit(store, phase, 'v', 2000, null), null, `${phase} passes through to answer not_open`);
            recordSubmission(store, phase, 'v', 'r2', 2000);
            assert.equal(lastSubmitAt(store, 'v'), null, `${phase} does not start a cooldown`);
        }
    });

    it('rejects cooldowns that are negative, fractional or over 120 minutes', () => {
        const store = freshStore();
        for (const bad of [-1, 1.5, 121 * MIN]) assert.throws(() => setCooldown(store, bad));
        setCooldown(store, 120 * MIN);
        assert.equal(getCooldown(store), 120 * MIN);
    });
});

describe('lottery phase', () => {
    it('answers not_open for every course and drops nothing', () => {
        const s: Submission = {
            requestId: 'r1',
            userId: 'u',
            majorDept: 'D',
            ts: 1,
            courses: [
                { courseId: 'C1', name: 'C1', category: '必修', department: 'D', capacity: 5 },
                { courseId: 'G1', name: 'G1', category: '通識', department: 'D', capacity: 5 },
            ],
        };
        const { results, writes } = allocate('lottery', s, new Map(), 1, [{ courseId: 'OLD', kind: 'seat' }]);
        assert.deepEqual(results.map((r) => [r.courseId, r.outcome, r.strategy]), [['C1', 'not_open', null], ['G1', 'not_open', null]]);
        assert.deepEqual(writes, []);
    });
});

describe('admin queries', () => {
    function seeded(): Sql {
        const store = freshStore();
        for (let i = 0; i < 7; i += 1) {
            store.all(`INSERT INTO seats VALUES ('HOT', ?, ?, ?, ?, 0)`, `u${i}`, i % 2 ? 'general' : 'reserved', 100 - i, `r${i}`);
        }
        store.all(`INSERT INTO seats VALUES ('SMALL', 'u0', 'general', 5, 'rx', 0)`);
        for (let i = 0; i < 3; i += 1) store.all(`INSERT INTO lottery_entries VALUES ('GE', ?, ?, ?)`, `u${i}`, i, `l${i}`);
        store.all(`INSERT INTO course_caps VALUES ('HOT', '必修', 60, 0), ('SMALL', '選修', 30, 0), ('GE', '通識', 30, 0)`);
        recordSubmission(store, 'phase1', 'u0', 'r0', 1234);
        recordSubmission(store, 'phase1', 'u1', 'r1', 1300);
        rebuildCounts(store);
        return store;
    }

    it('pages a roster in serving order by cursor, with the total from the counters', () => {
        const store = seeded();
        const first = adminRoster(store, 'HOT', { limit: 3 });
        assert.equal(first.kind, 'fcfs');
        assert.deepEqual([first.total, first.limit], [7, 3]);
        assert.deepEqual(first.items.map((r) => r.userId), ['u6', 'u5', 'u4'], 'earliest ts first');
        assert.deepEqual(first.items[0], { userId: 'u6', pool: 'reserved', ts: 94 });
        const second = adminRoster(store, 'HOT', { limit: 3, after: first.next });
        assert.deepEqual(second.items.map((r) => r.userId), ['u3', 'u2', 'u1']);
        const last = adminRoster(store, 'HOT', { limit: 3, after: second.next });
        assert.deepEqual(last.items.map((r) => r.userId), ['u0']);
        assert.equal(last.next, null, 'a short page ends the list');
        assert.deepEqual(adminRoster(store, 'HOT', { limit: 3, after: 'garbage' }).items.map((r) => r.userId), ['u6', 'u5', 'u4']);
    });

    it('a lottery roster has no pool, and the default page is 50, capped at 200', () => {
        const store = seeded();
        const pool = adminRoster(store, 'GE');
        assert.equal(pool.kind, 'lottery');
        assert.deepEqual(pool.items, [{ userId: 'u0', ts: 0 }, { userId: 'u1', ts: 1 }, { userId: 'u2', ts: 2 }]);
        assert.equal(pool.limit, 50);
        assert.equal(adminRoster(store, 'GE', { limit: 10_000 }).limit, 200);
        assert.equal(adminRoster(store, 'GE', { limit: 0 }).limit, 1);
    });

    it('lists courses by kind of their category, busiest first, one page at a time', () => {
        const store = seeded();
        assert.deepEqual(adminCourses(store, { kind: 'fcfs', limit: 1 }), { items: [{ courseId: 'HOT', count: 7 }], offset: 0, limit: 1, hasMore: true });
        assert.deepEqual(adminCourses(store, { kind: 'fcfs', offset: 1, limit: 1 }), { items: [{ courseId: 'SMALL', count: 1 }], offset: 1, limit: 1, hasMore: false });
        assert.deepEqual(adminCourses(store, { kind: 'lottery' }).items, [{ courseId: 'GE', count: 3 }]);
    });

    it('overview and student lookup', () => {
        const store = seeded();
        assert.deepEqual(adminOverview(store), { submittedUsers: 2, seats: 8, lotteryEntries: 3, lotteryCourses: 1 });
        assert.deepEqual(adminStudent(store, 'u0'), {
            holdings: [
                { courseId: 'HOT', kind: 'seat' },
                { courseId: 'SMALL', kind: 'seat' },
                { courseId: 'GE', kind: 'lottery' },
            ],
            lastSubmitAt: 1234,
        });
        assert.deepEqual(adminStudent(store, 'nobody'), { holdings: [], lastSubmitAt: null });
    });
});

describe('stale lottery entries', () => {
    function withLegacy(): Sql {
        const store = freshStore();
        store.all(`INSERT INTO course_caps VALUES ('0332', '共同', 50, 0), ('0333', '共同', 50, 0), ('GE', '通識', 30, 0), ('CS', '必修', 30, 0)`);
        for (const c of ['0332', '0333', 'GE']) {
            for (let i = 0; i < 3; i += 1) store.all(`INSERT INTO lottery_entries VALUES (?, ?, ?, ?)`, c, `u${i}`, i, `${c}-${i}`);
        }
        store.all(`INSERT INTO seats VALUES ('0332', 'u0', 'general', 9, 'rs', 9)`);
        rebuildCounts(store);
        return store;
    }

    it('deletes entries only on courses phase 1 serves first come, and a second run deletes nothing', () => {
        const store = withLegacy();
        assert.equal(purgeStaleLottery(store), 6);
        assert.deepEqual(listLotteryEntries(store).items.map((e) => e.courseId), ['GE', 'GE', 'GE'], 'lottery courses keep theirs');
        assert.equal(store.all<{ n: number }>('SELECT COUNT(*) AS n FROM seats')[0]!.n, 1, 'seats are untouched');
        assert.equal(purgeStaleLottery(store), 0);
    });

    it('lists entries by course then user with a keyset cursor; default 500, capped at 1000', () => {
        const store = withLegacy();
        const first = listLotteryEntries(store, { limit: 4 });
        assert.deepEqual([first.total, first.limit], [9, 4]);
        assert.deepEqual(first.items, [
            { courseId: '0332', userId: 'u0' },
            { courseId: '0332', userId: 'u1' },
            { courseId: '0332', userId: 'u2' },
            { courseId: '0333', userId: 'u0' },
        ]);
        const seen = [...first.items];
        for (let after = first.next; after; ) {
            const p = listLotteryEntries(store, { after, limit: 4 });
            seen.push(...p.items);
            after = p.next;
        }
        assert.equal(seen.length, 9, 'every entry once');
        assert.equal(new Set(seen.map((e) => `${e.courseId}/${e.userId}`)).size, 9, 'no repeats across pages');
        assert.equal(listLotteryEntries(store).limit, 500);
        assert.equal(listLotteryEntries(store, { limit: 5000 }).limit, 1000);
    });
});

describe('counters', () => {
    const counted = (store: Sql) => {
        const n = (q: string) => store.all<{ n: number }>(q)[0]!.n;
        return {
            submittedUsers: n('SELECT COUNT(*) AS n FROM submissions'),
            seats: n('SELECT COUNT(*) AS n FROM seats'),
            lotteryEntries: n('SELECT COUNT(*) AS n FROM lottery_entries'),
            lotteryCourses: n('SELECT COUNT(DISTINCT course_id) AS n FROM lottery_entries'),
        };
    };

    it('stay equal to a full COUNT through adds, drops, purges and resubmits', () => {
        const store = freshStore();
        ensureCounts(store);
        store.all(`INSERT INTO course_caps VALUES ('CU', '共同', 50, 0), ('GE', '通識', 30, 0)`);
        addSeat(store, { courseId: 'CS', userId: 'a', pool: 'general', ts: 1, requestId: 'r', decidedAt: 1 });
        addSeat(store, { courseId: 'CS', userId: 'b', pool: 'reserved', ts: 2, requestId: 'r', decidedAt: 2 });
        addLottery(store, { courseId: 'GE', userId: 'a', ts: 3, requestId: 'r' });
        addLottery(store, { courseId: 'CU', userId: 'b', ts: 4, requestId: 'r' });
        recordSubmission(store, 'phase1', 'a', 'r1', 10);
        recordSubmission(store, 'phase1', 'a', 'r2', 20);
        recordSubmission(store, 'phase1', 'b', 'r3', 30);
        assert.deepEqual(adminOverview(store), counted(store));
        dropSeat(store, 'CS', 'b');
        dropSeat(store, 'CS', 'nobody');
        dropLottery(store, 'GE', 'a');
        dropLottery(store, 'GE', 'a');
        assert.deepEqual(adminOverview(store), counted(store));
        assert.equal(purgeStaleLottery(store), 1);
        assert.deepEqual(adminOverview(store), counted(store));
        assert.deepEqual(courseCounts(store, 'CS'), { seatsReserved: 0, seatsGeneral: 1, lottery: 0 });
        assert.deepEqual(courseCounts(store, 'NONE'), { seatsReserved: 0, seatsGeneral: 0, lottery: 0 });
    });

    it('build once from existing rows; a second ensure does not rebuild', () => {
        const store = freshStore();
        store.all(`INSERT INTO seats VALUES ('X', 'u', 'general', 1, 'r', 1)`);
        ensureCounts(store);
        assert.equal(adminOverview(store).seats, 1);
        store.all(`INSERT INTO seats VALUES ('X', 'v', 'general', 2, 'r', 2)`);
        ensureCounts(store);
        assert.equal(adminOverview(store).seats, 1, 'raw inserts after the build are not rescanned');
    });
});

describe('LoadMeter', () => {
    it('counts the last 1 and 5 minutes and averages arrival-to-decision time', () => {
        const m = new LoadMeter();
        const t0 = 1_000_000;
        assert.deepEqual(m.read(t0, 0), { queued: 0, accepted1m: 0, accepted5m: 0, cooldownRejected5m: 0, avgDecideMs5m: null });
        m.accept(t0 - 100, t0); // 100 ms
        m.accept(t0 + 3 * MIN, t0 + 3 * MIN + 300); // 300 ms
        m.reject(t0 + 1000);
        m.reject(t0 + 4 * MIN);
        assert.deepEqual(m.read(t0 + 4 * MIN, 2), { queued: 2, accepted1m: 1, accepted5m: 2, cooldownRejected5m: 2, avgDecideMs5m: 200 });
        assert.deepEqual(m.read(t0 + 5 * MIN + 2000, 0), { queued: 0, accepted1m: 0, accepted5m: 1, cooldownRejected5m: 1, avgDecideMs5m: 300 }, 'older than 5 minutes falls off');
        assert.deepEqual(m.read(t0 + 20 * MIN, 0).accepted5m, 0);
    });
});
