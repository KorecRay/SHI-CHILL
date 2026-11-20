import { describe, expect, it } from 'vitest';
import {
    CROSS_CAMPUS_FLOOR_SCORE,
    LUNCH_MIN,
    SAME_BUILDING_BONUS,
    UNKNOWN_FLOOR_PENALTY,
    WORST_WEIGHT,
    computeCommute,
    ratioScore,
    transitionLabel,
} from '../../src/domain/commute';
import type { Course, Day, Period } from '../../src/domain/types';

type Slot = [Day, Period, string];

function course(id: string, slots: Slot[]): Course {
    return {
        id,
        code: id,
        name: id,
        dept: 'D',
        teacher: 'T',
        credits: 3,
        type: '必修',
        timeSlots: slots.map(([day, period, location]) => ({ day, period, location })),
        rating: null,
    };
}

/** One course per slot, all on Tuesday. */
const tuesday = (...slots: [Period, string][]) => slots.map(([p, loc], i) => course(`c${i}`, [[2, p, loc]]));
const only = (courses: Course[]) => {
    const r = computeCommute(courses);
    expect(r?.transitions).toHaveLength(1);
    return r!.transitions[0]!;
};

describe('ratioScore', () => {
    it('follows the curve and clamps at both ends', () => {
        expect(ratioScore(0)).toBe(0);
        expect(ratioScore(0.35)).toBe(50);
        expect(ratioScore(0.8)).toBe(80);
        expect(ratioScore(5)).toBe(100);
    });
});

describe('computeCommute: what counts as a move', () => {
    it('is null with nothing scheduled, or a single course', () => {
        expect(computeCommute([])).toBeNull();
        expect(computeCommute(tuesday(['3', '和平 誠101']))).toBeNull();
    });

    it('does not count a course staying put over back-to-back periods', () => {
        const c = course('a', [
            [2, '3', '和平 誠101'],
            [2, '4', '和平 誠101'],
        ]);
        expect(computeCommute([c])).toBeNull();
    });

    it('does not count two courses in the same room, nor fold them into the average', () => {
        expect(computeCommute(tuesday(['3', '和平 誠101'], ['4', '和平 誠101']))).toBeNull();
        const r = computeCommute(tuesday(['3', '和平 誠101'], ['4', '和平 誠101'], ['5', '和平 誠102']));
        expect(r?.transitions).toHaveLength(1);
        expect(r?.unresolved).toBe(0);
    });

    it('does not link different days', () => {
        const a = course('a', [[2, '3', '和平 誠101']]);
        const b = course('b', [[3, '4', '公館 S101']]);
        expect(computeCommute([a, b])).toBeNull();
    });

    it('skips rooms it cannot place and counts them as unresolved', () => {
        const r = computeCommute(
            tuesday(['2', '和平 誠101'], ['3', '教室自排'], ['4', '和平 誠101'], ['5', '和平 不存在'], ['6', '和平 誠101'], ['7', '和平 誠102']),
        );
        expect(r?.transitions).toHaveLength(1);
        expect(r?.unresolved).toBe(4);
        expect(computeCommute(tuesday(['3', '和平 誠101'], ['4', '教室自排']))).toBeNull();
        const r2 = computeCommute(tuesday(['3', '和平 誠101'], ['4', '和平 誠102'], ['5', '校外教室']));
        expect(r2?.transitions).toHaveLength(1);
        expect(r2?.unresolved).toBe(1);
    });
});

describe('computeCommute: one move', () => {
    it('same building, same floor, other room is the bonus alone', () => {
        const t = only(tuesday(['3', '和平 誠101'], ['4', '和平 誠102']));
        expect(t.sameBuilding).toBe(true);
        expect(t.score).toBe(SAME_BUILDING_BONUS);
    });

    it('counts each floor as 15 m, by |f1 − f2| only', () => {
        // 3 floors = 45 m → 0.64 min of a 10-min break → ratio 0.064 → 6.4, plus the same-building 1.
        const t = only(tuesday(['3', '和平 誠101'], ['4', '和平 誠401']));
        expect(t.floorDelta).toBe(3);
        expect(t.score).toBe(7);
    });

    it('adds a fixed penalty when a floor cannot be parsed', () => {
        // 知音劇場 and 綜301 are both in the 綜合大樓.
        const t = only(tuesday(['3', '和平 知音劇場'], ['4', '和平 綜301']));
        expect(t.floorUnknown).toBe(true);
        expect(t.floorDelta).toBe(0);
        expect(t.score).toBe(SAME_BUILDING_BONUS + UNKNOWN_FLOOR_PENALTY);
    });

    it('和平一 → 和平二 is a jog in a 10-minute break and late in a 5-minute one', () => {
        const ten = only(tuesday(['3', '和平 誠101'], ['4', '和平 工101']));
        expect(ten.crossCampus).toBe(false);
        expect(ten.score).toBeGreaterThanOrEqual(70);
        expect(ten.score).toBeLessThan(80);
        expect(ten.late).toBe(false);
        const five = only(tuesday(['B', '和平 誠101'], ['C', '和平 工101']));
        expect(five.gapMin).toBe(5);
        expect(five.late).toBe(true);
    });

    it('crossing campuses in a 10-minute break is 100 and late', () => {
        const t = only(tuesday(['3', '和平 誠101'], ['4', '公館 S101']));
        expect(t.crossCampus).toBe(true);
        expect(t.needMin).toBe(25);
        expect(t.score).toBe(100);
        expect(t.late).toBe(true);
    });

    it('crossing campuses with one free period is held at the floor score', () => {
        const t75 = only(tuesday(['10', '和平 誠101'], ['B', '公館 S101']));
        expect(t75.gapMin).toBe(75);
        expect(t75.score).toBe(CROSS_CAMPUS_FLOOR_SCORE);
        const t80 = only(tuesday(['2', '和平 誠101'], ['4', '公館 S101']));
        expect(t80.gapMin).toBe(80);
        expect(t80.score).toBe(CROSS_CAMPUS_FLOOR_SCORE);
    });

    it('crossing campuses with two free periods follows the curve', () => {
        const t = only(tuesday(['7', '和平 誠101'], ['10', '公館 S101']));
        expect(t.gapMin).toBe(140);
        expect(t.score).toBe(22);
        expect(t.late).toBe(false);
    });

    it('crossing campuses from a morning class into the first afternoon one loses lunch from the break', () => {
        // 4→6: 70 min − 30 for lunch = 40 → ratio 0.625 → 71, above the 55 floor.
        const t46 = only(tuesday(['4', '和平 誠101'], ['6', '公館 S101']));
        expect(t46.overLunch).toBe(true);
        expect(t46.gapMin).toBe(70 - LUNCH_MIN);
        expect(t46.score).toBe(71);
        // 3→6: 130 − 30 = 100 → ratio 0.25 → 33, up from 24.
        expect(only(tuesday(['3', '和平 誠101'], ['6', '公館 S101'])).score).toBe(33);
        expect(only(tuesday(['3', '和平 誠101'], ['5', '公館 S101'])).score).toBe(71);
    });

    it('lunch only matters for cross-campus moves', () => {
        const t = only(tuesday(['4', '和平 誠101'], ['6', '和平 工101']));
        expect(t.overLunch).toBe(false);
        expect(t.gapMin).toBe(70);
    });

    it('the floor score is for cross-campus only', () => {
        const t = only(tuesday(['3', '和平 誠101'], ['5', '和平 正101']));
        expect(t.score).toBeLessThan(10);
    });

    it('treats 雲和 as part of the 和平 group', () => {
        const t = only(tuesday(['3', '和平 誠101'], ['4', '和平 雲101']));
        expect(t.crossCampus).toBe(false);
    });

    it('labels a move by day, periods and rooms', () => {
        const t = only(tuesday(['3', '和平 誠101'], ['4', '公館 S101']));
        expect(transitionLabel(t)).toBe('週二 3→4 誠101 → S101');
    });
});

describe('computeCommute: total', () => {
    it('weights the hardest move against the mean and picks the tier', () => {
        const r = computeCommute(tuesday(['3', '和平 誠101'], ['4', '公館 S101'], ['5', '公館 S102']))!;
        const scores = r.transitions.map((t) => t.score);
        const mean = scores.reduce((s, x) => s + x, 0) / scores.length;
        expect(r.score).toBe(Math.round(WORST_WEIGHT * Math.max(...scores) + (1 - WORST_WEIGHT) * mean));
        expect(r.worst.crossCampus).toBe(true);
        expect(r.tier.slogan).toBe('多運動好');
        expect(r.factors.map((f) => f.key)).toEqual(['worst', 'mean', 'cross']);
    });

    it('sums the flat distance of every scored move', () => {
        const r = computeCommute(tuesday(['3', '和平 誠101'], ['4', '公館 S101'], ['5', '公館 S102']))!;
        expect(r.totalMeters).toBe(Math.round(r.transitions.reduce((s, t) => s + t.meters, 0)));
        expect(r.totalMeters).toBeGreaterThan(2000);
    });

    it('a day in one building is easy going and has no cross-campus factor', () => {
        const r = computeCommute(tuesday(['3', '和平 誠101'], ['4', '和平 誠102'], ['5', '和平 誠103']))!;
        expect(r.tier.slogan).toBe('很近');
        expect(r.totalMeters).toBe(0);
        expect(r.factors.map((f) => f.key)).toEqual(['worst', 'mean']);
    });
});
