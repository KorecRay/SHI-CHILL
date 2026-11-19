import { describe, expect, it } from 'vitest';
import { CHILL_BELOW_CREDITS, CREDIT_STRESS_CURVE, RATING_NUDGE, STRESS_TIERS, computeStress, creditStress, stressTier } from '../../src/domain/stress';
import type { Course, CourseRating } from '../../src/domain/types';

function course(id: string, credits: number, rating: CourseRating | null): Course {
  return { id, code: id, name: id, dept: 'D', teacher: 'T', credits, type: '選修', timeSlots: [], rating };
}

const easy: CourseRating = { difficulty: 5, homework: 5, examProject: 5, gain: 1 };
const hard: CourseRating = { difficulty: 1, homework: 1, examProject: 1, gain: 5 };
const mid: CourseRating = { difficulty: 3, homework: 3, examProject: 3, gain: 3 };
const at = (credits: number, rating: CourseRating | null) => computeStress({ courses: [course('x', 3, rating)], totalCredits: credits })?.score;
const ctx = (courses: Course[]) => ({ courses, totalCredits: courses.reduce((s, c) => s + c.credits, 0) });

describe('computeStress', () => {
  it('returns null when nothing is scheduled', () => {
    expect(computeStress({ courses: [], totalCredits: 0 })).toBeNull();
  });

  it('few credits and easy ratings are too chill', () => {
    const r = computeStress(ctx([course('a', 3, easy), course('b', 3, easy)]));
    expect(r?.score).toBeLessThan(40);
    expect(r?.tier.slogan).toBe('你過於CHILL了');
  });

  it('many credits and hard ratings are the most stressful tier', () => {
    const r = computeStress(ctx(Array.from({ length: 10 }, (_, i) => course(`h${i}`, 3, hard))));
    expect(r?.score).toBeGreaterThanOrEqual(80);
    expect(r?.tier.slogan).toBe('很硬');
  });

  it('splits ratings into difficulty, homework and exam/project, each higher when harder', () => {
    const rating: CourseRating = { difficulty: 1, homework: 3, examProject: 5, gain: 2 };
    const r = computeStress({ courses: [course('a', 3, rating)], totalCredits: 21 });
    expect(r?.factors).toEqual([
      { key: 'credits', label: '學分負擔', score: 60 },
      { key: 'difficulty', label: '難度', score: 100 },
      { key: 'homework', label: '作業壓力', score: 50 },
      { key: 'examProject', label: '考試/專案', score: 0 },
    ]);
    expect(r?.score).toBe(60);
  });

  it('credits set the score; ratings only nudge it, harder up by 0.3 and easier down by half that', () => {
    expect(RATING_NUDGE).toEqual({ harder: 0.3, easier: 0.15 });
    expect(at(21, mid)).toBe(60);
    expect(at(21, hard)).toBe(75);
    expect(at(21, easy)).toBe(53);
    expect(at(26, mid)).toBe(80);
  });

  it('stays too chill below 17 credits however hard the ratings', () => {
    expect(CHILL_BELOW_CREDITS).toBe(17);
    expect(stressTier(at(16, hard)!).slogan).toBe('你過於CHILL了');
    expect(at(17, hard)).toBe(55);
  });

  it('without any ratings only credits count, and unrated courses are reported', () => {
    const r = computeStress(ctx([course('a', 3, null), course('b', 18, null)]));
    expect(r?.factors.map((f) => f.key)).toEqual(['credits']);
    expect(r?.score).toBe(60);
    expect(r?.unrated).toBe(2);
  });

  it('weights ratings by credits and skips unrated courses', () => {
    const r = computeStress(ctx([course('a', 3, easy), course('b', 1, hard), course('c', 2, null)]));
    expect(r?.factors.find((f) => f.key === 'homework')?.score).toBe(25);
    expect(r?.unrated).toBe(1);
  });

  it('a score belongs to the first tier it is below: <40, 40–60, 60–80, 80+', () => {
    expect(STRESS_TIERS.map((t) => t.below)).toEqual([40, 60, 80, Infinity]);
    const slogan = (n: number) => stressTier(n).slogan;
    expect([0, 39].map(slogan)).toEqual(['你過於CHILL了', '你過於CHILL了']);
    expect([40, 59].map(slogan)).toEqual(['輕鬆', '輕鬆']);
    expect([60, 79].map(slogan)).toEqual(['有點硬', '有點硬']);
    expect([80, 100].map(slogan)).toEqual(['很硬', '很硬']);
  });
});

describe('creditStress', () => {
  it('17–21 credits is 40–60, 21–26 is 60–80, and above 26 is past 80', () => {
    expect([17, 19, 21].map(creditStress)).toEqual([40, 50, 60]);
    expect([21, 26].map(creditStress)).toEqual([60, 80]);
    expect(creditStress(23)).toBe(68);
    expect(stressTier(creditStress(19)).slogan).toBe('輕鬆');
    expect(stressTier(creditStress(23)).slogan).toBe('有點硬');
    expect(stressTier(creditStress(27)).slogan).toBe('很硬');
  });

  it('clamps outside the curve and interpolates between its points', () => {
    expect(CREDIT_STRESS_CURVE[0]).toEqual([12, 0]);
    expect(creditStress(0)).toBe(0);
    expect(creditStress(12)).toBe(0);
    expect(creditStress(30)).toBe(100);
    expect(creditStress(40)).toBe(100);
    expect(stressTier(creditStress(16)).slogan).toBe('你過於CHILL了');
  });
});
