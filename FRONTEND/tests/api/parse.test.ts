import { describe, expect, it } from 'vitest';
import { parseCourse } from '../../src/api/parse';

const base = { id: 'c1', code: 'X', name: 'N', dept: 'D', teacher: 'T', credits: 3, type: '必', timeSlots: [] };
const rating = { difficulty: 3, homework: 3.1, examProject: 3.5, gain: 4.2 };

describe('parseCourse rating', () => {
    it('parses a complete rating', () => {
        expect(parseCourse({ ...base, rating })?.rating).toEqual(rating);
    });

    it('turns a missing, partial or out-of-range rating into null but keeps the course', () => {
        for (const bad of [undefined, null, 'x', { ...rating, gain: undefined }, { ...rating, homework: 5.1 }, { ...rating, difficulty: 0.9 }]) {
            const course = parseCourse({ ...base, rating: bad });
            expect(course?.id).toBe('c1');
            expect(course?.rating).toBeNull();
        }
    });
});
