/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cryptoRng, drawLottery, lotterySeats, type LotteryEntry, type Rng } from '../../src/enrollment/lottery.ts';

/** mulberry32: a fixed seed gives a fixed sequence. */
function seeded(seed: number): Rng {
    let a = seed >>> 0;
    return (bound) => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000) * bound);
    };
}

const entries = (courseId: string, n: number): LotteryEntry[] => Array.from({ length: n }, (_, i) => ({ courseId, userId: `u${i}` }));
const winners = (rs: { courseId: string; userId: string; won: boolean }[], courseId: string) =>
    rs.filter((r) => r.courseId === courseId && r.won).map((r) => r.userId);

describe('lotterySeats', () => {
    it('uses the full course limit, so pre-enrolment never shrinks a lottery course', () => {
        const fullyPreEnrolled = { capacity: 50, preEnrolled: 50 };
        const seats = lotterySeats([['1023', fullyPreEnrolled]]);
        assert.equal(seats.get('1023'), 50);
        const rs = drawLottery(entries('1023', 2), seats, seeded(7));
        assert.deepEqual(rs.map((r) => r.won), [true, true], 'under the limit, everyone wins');
    });
});

describe('drawLottery', () => {
    it('no more entries than seats: everyone wins', () => {
        const rs = drawLottery(entries('G1', 3), new Map([['G1', 3]]), seeded(1));
        assert.deepEqual(rs.map((r) => r.won), [true, true, true]);
    });

    it('more entries than seats: exactly N distinct winners, the rest lose', () => {
        const rs = drawLottery([...entries('G1', 50), ...entries('G2', 4)], new Map([['G1', 7], ['G2', 10]]), seeded(42));
        assert.equal(rs.length, 54, 'one result per entry');
        const g1 = winners(rs, 'G1');
        assert.equal(g1.length, 7);
        assert.equal(new Set(g1).size, 7, 'no duplicates');
        assert.equal(winners(rs, 'G2').length, 4, 'courses are drawn independently');
    });

    it('0 seats, negative seats or a course missing from the map: nobody wins', () => {
        const rs = drawLottery([...entries('A', 3), ...entries('B', 3), ...entries('C', 3)], new Map([['A', 0], ['B', -5]]), seeded(1));
        assert.ok(rs.every((r) => !r.won));
    });

    it('a fixed seed gives a fixed draw; another seed differs', () => {
        const draw = (seed: number) => winners(drawLottery(entries('G1', 100), new Map([['G1', 10]]), seeded(seed)), 'G1');
        assert.deepEqual(draw(7), draw(7));
        assert.notDeepEqual(draw(7), draw(8));
    });

    it('every entry has a fair chance', () => {
        const hits = new Array<number>(10).fill(0);
        for (let seed = 0; seed < 2000; seed += 1) {
            for (const u of winners(drawLottery(entries('G1', 10), new Map([['G1', 3]]), seeded(seed)), 'G1')) hits[Number(u.slice(1))]! += 1;
        }
        // Expected 600 each (2000 × 3/10); a biased shuffle lands far outside ±100.
        for (const h of hits) assert.ok(Math.abs(h - 600) < 100, `hits ${hits.join(',')}`);
    });

    it('cryptoRng stays in range', () => {
        for (const bound of [1, 2, 3, 1000, 2 ** 31 + 1]) {
            for (let i = 0; i < 200; i += 1) {
                const v = cryptoRng(bound);
                assert.ok(Number.isInteger(v) && v >= 0 && v < bound);
            }
        }
    });
});
