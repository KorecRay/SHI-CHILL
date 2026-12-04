import { describe, expect, it } from 'vitest';
import { isLotterySeats, parseLiveSeats } from '../../src/api/enroll';
import { cooldownSecondsLeft } from '../../src/hooks/useCooldownRefresh';

describe('parseLiveSeats', () => {
    it('parses rows and drops ones without a courseId', () => {
        const rows = parseLiveSeats([
            { courseId: 'a', capacity: 60, taken: 60, lotteryEntries: 0 },
            { courseId: 'b', capacity: 0, taken: 3, lotteryEntries: 12, strategy: 'lottery' },
            { capacity: 5 },
            'junk',
        ]);
        expect(rows).toEqual([
            { courseId: 'a', capacity: 60, taken: 60, lotteryEntries: 0, strategy: null },
            { courseId: 'b', capacity: 0, taken: 3, lotteryEntries: 12, strategy: 'lottery' },
        ]);
    });

    it('turns bad counts into 0 and a non-array into an empty list', () => {
        expect(parseLiveSeats([{ courseId: 'a', capacity: '5', taken: -1, lotteryEntries: NaN, strategy: 'raffle' }])).toEqual([
            { courseId: 'a', capacity: 0, taken: 0, lotteryEntries: 0, strategy: null },
        ]);
        expect(parseLiveSeats({ error: 'x' })).toEqual([]);
    });

    it('uses strategy when sent, else lotteryEntries', () => {
        const base = { courseId: 'a', capacity: 10, taken: 1 };
        expect(isLotterySeats({ ...base, lotteryEntries: 0, strategy: 'lottery' })).toBe(true);
        expect(isLotterySeats({ ...base, lotteryEntries: 4, strategy: 'fcfs' })).toBe(false);
        expect(isLotterySeats({ ...base, lotteryEntries: 4, strategy: null })).toBe(true);
        expect(isLotterySeats({ ...base, lotteryEntries: 0, strategy: null })).toBe(false);
    });
});

describe('cooldownSecondsLeft', () => {
    it('rounds up and never goes negative', () => {
        expect(cooldownSecondsLeft(10_000, 0)).toBe(10);
        expect(cooldownSecondsLeft(10_000, 9_001)).toBe(1);
        expect(cooldownSecondsLeft(10_000, 10_000)).toBe(0);
        expect(cooldownSecondsLeft(0, 5_000)).toBe(0);
    });
});
