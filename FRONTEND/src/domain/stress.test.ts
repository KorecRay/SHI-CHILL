import { describe, expect, it } from 'vitest';
import { STRESS_FACTORS, STRESS_TIERS, computeStress, stressTier } from './stress';
import type { Course, CourseRating } from './types';

function course(id: string, credits: number, rating: CourseRating | null): Course {
  return { id, code: id, name: id, dept: 'D', teacher: 'T', credits, type: '選修', timeSlots: [], rating };
}

const easy: CourseRating = { difficulty: 5, homework: 5, examProject: 5, gain: 1 };
const hard: CourseRating = { difficulty: 1, homework: 1, examProject: 1, gain: 5 };
const ctx = (courses: Course[]) => ({ courses, totalCredits: courses.reduce((s, c) => s + c.credits, 0) });

describe('computeStress', () => {
  it('returns null when nothing is scheduled', () => {
    expect(computeStress({ courses: [], totalCredits: 0 })).toBeNull();
  });

  it('few credits and easy ratings are the calmest tier', () => {
    const r = computeStress(ctx([course('a', 3, easy), course('b', 3, easy)]));
    expect(r?.score).toBeLessThanOrEqual(15);
    expect(r?.tier.slogan).toBe('WOW, so CHILL');
  });

  it('many credits and hard ratings are the most stressful tier', () => {
    const r = computeStress(ctx(Array.from({ length: 10 }, (_, i) => course(`h${i}`, 3, hard))));
    expect(r?.score).toBeGreaterThan(60);
    expect(r?.tier.slogan).toBe('爆肝警報');
  });

  it('splits ratings into difficulty, homework and exam/project, each higher when harder', () => {
    const rating: CourseRating = { difficulty: 1, homework: 3, examProject: 5, gain: 2 };
    const r = computeStress({ courses: [course('a', 3, rating)], totalCredits: 21 });
    expect(r?.factors).toEqual([
      { key: 'credits', label: '學分負擔', score: 50 },
      { key: 'difficulty', label: '難度', score: 100 },
      { key: 'homework', label: '作業壓力', score: 50 },
      { key: 'examProject', label: '考試/專案', score: 0 },
    ]);
    expect(r?.score).toBe(50);
  });

  it('weights credits 0.4 and each rating axis 0.2; gain is not a factor', () => {
    expect(STRESS_FACTORS.map((f) => [f.key, f.weight])).toEqual([
      ['credits', 0.4],
      ['difficulty', 0.2],
      ['homework', 0.2],
      ['examProject', 0.2],
    ]);
  });

  it('without any ratings only credits count, and unrated courses are reported', () => {
    const r = computeStress(ctx([course('a', 3, null), course('b', 18, null)]));
    expect(r?.factors.map((f) => f.key)).toEqual(['credits']);
    expect(r?.score).toBe(50);
    expect(r?.unrated).toBe(2);
  });

  it('weights ratings by credits and skips unrated courses', () => {
    const r = computeStress(ctx([course('a', 3, easy), course('b', 1, hard), course('c', 2, null)]));
    expect(r?.factors.find((f) => f.key === 'homework')?.score).toBe(25);
    expect(r?.unrated).toBe(1);
  });

  it('a score belongs to the first tier whose max it does not exceed', () => {
    expect(STRESS_TIERS.map((t) => t.max)).toEqual([15, 30, 45, 60, 100]);
    expect(stressTier(0).slogan).toBe('WOW, so CHILL');
    expect(stressTier(15).slogan).toBe('WOW, so CHILL');
    expect(stressTier(16).slogan).toBe('輕鬆愉快');
    expect(stressTier(45).slogan).toBe('穩穩的');
    expect(stressTier(60).slogan).toBe('有點硬');
    expect(stressTier(61).slogan).toBe('爆肝警報');
    expect(stressTier(100).slogan).toBe('爆肝警報');
  });
});
