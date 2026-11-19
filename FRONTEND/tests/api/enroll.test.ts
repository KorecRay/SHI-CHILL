import { describe, expect, it } from 'vitest';
import { parseEnrollResponse, parseEnrollStatus } from '../../src/api/enroll';

describe('parseEnrollStatus', () => {
    it('parses a well-formed status', () => {
        const s = parseEnrollStatus({
            phase: 'phase1',
            courses: [
                { courseId: 'a', strategy: 'fcfs', capacity: 50, taken: 33, outcome: 'enrolled' },
                { courseId: 'b', strategy: 'lottery', capacity: 0, taken: 7, outcome: null },
            ],
        });
        expect(s).toEqual({
            phase: 'phase1',
            courses: [
                { courseId: 'a', strategy: 'fcfs', capacity: 50, taken: 33, outcome: 'enrolled' },
                { courseId: 'b', strategy: 'lottery', capacity: 0, taken: 7, outcome: null },
            ],
        });
    });

    it('treats an unknown phase as closed and keeps an unknown outcome visible', () => {
        const s = parseEnrollStatus({
            phase: 'phase9',
            courses: [{ courseId: 'a', strategy: 'raffle', capacity: '5', taken: -1, outcome: 'dropped' }, { strategy: 'fcfs' }, 'junk'],
        });
        expect(s.phase).toBe('closed');
        expect(s.courses).toEqual([{ courseId: 'a', strategy: null, capacity: 0, taken: 0, outcome: 'unknown' }]);
    });

    it('survives a non-object body', () => {
        expect(parseEnrollStatus(null)).toEqual({ phase: 'closed', courses: [] });
    });
});

describe('parseEnrollResponse', () => {
    it('parses results and maps a missing outcome to unknown', () => {
        const r = parseEnrollResponse({
            phase: 'phase1',
            submittedAt: 123,
            results: [
                { courseId: 'a', name: 'A', strategy: 'fcfs', outcome: 'full' },
                { courseId: 'b', name: 'B', strategy: 'lottery', outcome: 'already_registered' },
                { courseId: 'c', name: 'C', strategy: null },
            ],
        });
        expect(r.submittedAt).toBe(123);
        expect(r.results.map((x) => x.outcome)).toEqual(['full', 'already_registered', 'unknown']);
    });
});
