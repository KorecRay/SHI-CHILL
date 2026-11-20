import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isLotterySeats, parseLiveSeats, poll } from '../../src/api/enroll';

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

describe('poll', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('loads now and every interval, and stops after stop()', async () => {
        const load = vi.fn().mockResolvedValue(1);
        const onResult = vi.fn();
        const stop = poll(load, onResult, 15_000);
        await vi.advanceTimersByTimeAsync(0);
        expect(load).toHaveBeenCalledTimes(1);
        expect(onResult).toHaveBeenLastCalledWith({ ok: true, data: 1 });

        await vi.advanceTimersByTimeAsync(15_000);
        expect(load).toHaveBeenCalledTimes(2);

        stop();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(load).toHaveBeenCalledTimes(2);
        expect(onResult).toHaveBeenCalledTimes(2);
    });

    it('drops an answer that arrives after stop()', async () => {
        let resolve: (v: number) => void = () => {};
        const load = vi.fn(() => new Promise<number>((r) => (resolve = r)));
        const onResult = vi.fn();
        const stop = poll(load, onResult, 15_000);
        stop();
        resolve(1);
        await vi.advanceTimersByTimeAsync(30_000);
        expect(onResult).not.toHaveBeenCalled();
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('reports a failed load and keeps polling', async () => {
        const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(2);
        const onResult = vi.fn();
        const stop = poll(load, onResult, 15_000);
        await vi.advanceTimersByTimeAsync(0);
        expect(onResult).toHaveBeenLastCalledWith({ ok: false, error: expect.any(Error) });
        await vi.advanceTimersByTimeAsync(15_000);
        expect(onResult).toHaveBeenLastCalledWith({ ok: true, data: 2 });
        stop();
    });
});
