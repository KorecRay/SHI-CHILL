import { describe, expect, it } from 'vitest';
import { CATEGORY_LOAD_RULES, collectAlerts, type AlertContext } from '../../src/domain/alerts';
import { CREDIT_MAX, CREDIT_MIN } from '../../src/domain/credits';
import type { Course, Day, Period } from '../../src/domain/types';

function course(id: string, slots: [Day, Period][], extra: Partial<Course> = {}): Course {
    return {
        id,
        code: id,
        name: id,
        dept: '資訊工程學系',
        teacher: 'T',
        credits: 3,
        type: '必修',
        timeSlots: slots.map(([day, period]) => ({ day, period, location: 'R' })),
        rating: null,
        ...extra,
    };
}

const NORMAL_CREDITS = 20;
const ctx = (over: Partial<AlertContext> = {}): AlertContext => ({
    courses: [],
    totalCredits: NORMAL_CREDITS,
    holdingCount: 0,
    majorDept: '資訊工程學系',
    ...over,
});
const ids = (c: AlertContext) => collectAlerts(c).map((a) => a.id);
const find = (c: AlertContext, id: string) => collectAlerts(c).find((a) => a.id === id);
const dayOf = (day: Day, periods: Period[]): [Day, Period][] => periods.map((p) => [day, p]);

describe('collectAlerts: credits', () => {
    it('warns when over the maximum, not at it', () => {
        expect(find(ctx({ totalCredits: CREDIT_MAX + 1 }), 'overload')).toEqual({
            id: 'overload',
            level: 'warning',
            title: '超修',
            detail: `高於 ${CREDIT_MAX} 學分`,
        });
        expect(ids(ctx({ totalCredits: CREDIT_MAX }))).not.toContain('overload');
    });

    it('cautions below the minimum, but not at it or with nothing scheduled', () => {
        expect(find(ctx({ totalCredits: CREDIT_MIN - 1 }), 'underload')).toMatchObject({ level: 'caution', title: '低修' });
        expect(ids(ctx({ totalCredits: CREDIT_MIN }))).not.toContain('underload');
        expect(ids(ctx({ totalCredits: 0 }))).not.toContain('underload');
    });
});

describe('collectAlerts: time of day', () => {
    it('lists every day with a period 0 or 1 class, in weekday order', () => {
        const courses = [course('a', [[3, '1']]), course('b', [[1, '0']])];
        expect(find(ctx({ courses }), 'early')).toEqual({ id: 'early', level: 'caution', title: '早八', detail: '週一、週三' });
    });

    it('does not flag a day that starts at period 2', () => {
        expect(ids(ctx({ courses: [course('a', [[1, '2']])] }))).not.toContain('early');
    });

    it('flags evening classes with the latest end time per day', () => {
        const courses = [course('a', [[4, 'A'], [4, 'C']]), course('b', [[2, 'A']])];
        expect(find(ctx({ courses }), 'evening')).toEqual({
            id: 'evening',
            level: 'advisory',
            title: '晚課',
            detail: '週二到 19:30、週四到 21:20',
        });
    });

    it('does not flag period 10, which ends before the evening block', () => {
        expect(ids(ctx({ courses: [course('a', [[4, '10']])] }))).not.toContain('evening');
    });
});

describe('collectAlerts: full day', () => {
    it('cautions once per day with 8 or more periods', () => {
        const courses = [
            course('a', dayOf(2, ['1', '2', '3', '4'])),
            course('b', dayOf(2, ['5', '6', '7', '8', '9'])),
            course('c', dayOf(5, ['1', '2', '3', '4', '5', '6', '7', '8'])),
        ];
        const alerts = collectAlerts(ctx({ courses })).filter((a) => a.id.startsWith('full-day'));
        expect(alerts).toEqual([
            { id: 'full-day-2', level: 'caution', title: '週二滿堂', detail: '9 節' },
            { id: 'full-day-5', level: 'caution', title: '週五滿堂', detail: '8 節' },
        ]);
    });

    it('does not flag 7 periods', () => {
        const courses = [course('a', dayOf(2, ['1', '2', '3', '4', '5', '6', '7']))];
        expect(ids(ctx({ courses })).some((id) => id.startsWith('full-day'))).toBe(false);
    });

    it('counts a slot shared by two courses once', () => {
        const courses = [course('a', dayOf(2, ['1', '2', '3', '4', '5', '6', '7'])), course('b', [[2, '7']])];
        expect(ids(ctx({ courses })).some((id) => id.startsWith('full-day'))).toBe(false);
    });
});

describe('collectAlerts: unscheduled and holding', () => {
    it('counts courses without fixed times and names them', () => {
        const courses = [course('a', [[1, '3']]), course('密集', []), course('線上', [])];
        expect(find(ctx({ courses }), 'unscheduled')).toEqual({
            id: 'unscheduled',
            level: 'advisory',
            title: '2 門課沒有固定時間',
            detail: '密集、線上',
        });
        expect(ids(ctx({ courses: [course('a', [[1, '3']])] }))).not.toContain('unscheduled');
    });

    it('reports held courses only when there are some', () => {
        expect(find(ctx({ holdingCount: 3 }), 'holding')).toEqual({ id: 'holding', level: 'advisory', title: '3 門暫存課尚未排入' });
        expect(ids(ctx({ holdingCount: 0 }))).not.toContain('holding');
    });
});

describe('collectAlerts: empty schedule', () => {
    it('shows nothing with no courses and nothing held', () => {
        expect(collectAlerts(ctx({ totalCredits: 0 }))).toEqual([]);
    });

    it('shows only the holding alert when courses are held but none scheduled', () => {
        expect(ids(ctx({ totalCredits: 0, holdingCount: 2 }))).toEqual(['holding']);
    });
});

describe('collectAlerts: ordering', () => {
    it('puts warning first, then caution, then advisory, keeping rule order within a level', () => {
        const courses = [
            course('a', [[1, '0'], [1, 'B']]),
            course('b', dayOf(3, ['1', '2', '3', '4', '5', '6', '7', '8'])),
            course('c', []),
        ];
        const alerts = collectAlerts(ctx({ courses, totalCredits: CREDIT_MAX + 3, holdingCount: 1 }));
        expect(alerts.map((a) => a.level)).toEqual(['warning', 'caution', 'caution', 'advisory', 'advisory', 'advisory']);
        expect(alerts.map((a) => a.id)).toEqual(['overload', 'early', 'full-day-3', 'evening', 'unscheduled', 'holding']);
    });
});

describe('collectAlerts: commute', () => {
    const at = (id: string, day: Day, period: Period, location: string) =>
        course(id, [], { timeSlots: [{ day, period, location }] });

    it('warns when a move cannot be walked in the break, and marks cross-campus ones', () => {
        const courses = [at('a', 2, '3', '和平 誠101'), at('b', 2, '4', '公館 S101')];
        expect(find(ctx({ courses }), 'commute-late-2-3')).toEqual({
            id: 'commute-late-2-3',
            level: 'warning',
            title: '跑班可能來不及',
            detail: '週二 3→4 誠101 → S101（需搭車）',
        });
    });

    it('warns without the bus note for a late walk on one campus', () => {
        const courses = [at('a', 2, 'B', '和平 誠101'), at('b', 2, 'C', '和平 工101')];
        expect(find(ctx({ courses }), 'commute-late-2-12')?.detail).toBe('週二 B→C 誠101 → 工101');
    });

    it('stays quiet when there is time to walk', () => {
        const courses = [at('a', 2, '3', '和平 誠101'), at('b', 2, '4', '和平 正101'), at('c', 2, '6', '公館 S101')];
        expect(ids(ctx({ courses })).filter((i) => i.startsWith('commute-late'))).toEqual([]);
    });
});

describe('collectAlerts: category load', () => {
    const elective = (id: string, credits = 3, dept = '資訊工程學系') => course(id, [], { type: '選修', credits, dept, name: id });

    it('starts with the major-elective rule: 3+ credit courses, caution at 3, warning at 4', () => {
        expect(CATEGORY_LOAD_RULES[0]).toEqual({ category: '選修', label: '系選修', minCredits: 3, caution: 3, warning: 4 });
    });

    it('cautions at three heavy major electives and names them', () => {
        expect(find(ctx({ courses: ['甲', '乙', '丙'].map((n) => elective(n)) }), 'category-選修')).toEqual({
            id: 'category-選修',
            level: 'caution',
            title: '系選修偏重',
            detail: '3 門 3 學分以上：甲、乙、丙',
        });
    });

    it('warns at four', () => {
        expect(find(ctx({ courses: ['甲', '乙', '丙', '丁'].map((n) => elective(n)) }), 'category-選修')).toMatchObject({
            level: 'warning',
            title: '系選修過重',
        });
    });

    it('ignores light electives, other departments, and required courses', () => {
        const courses = [elective('甲'), elective('乙'), elective('輕', 2), elective('外', 3, '電機系（學）'), course('必', [], { credits: 3 })];
        expect(ids(ctx({ courses }))).not.toContain('category-選修');
    });
});
