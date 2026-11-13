import type { Course, CourseRating } from './types';

export interface StressContext {
    courses: Course[];
    totalCredits: number;
}

export interface StressFactor {
    key: string;
    label: string;
    weight: number;
    /** 0–100, higher is more stress; null when there is no data, and its weight goes to the other factors. */
    score: (ctx: StressContext) => number | null;
}

export type StressTone = 'green' | 'teal' | 'blue' | 'amber' | 'red';

export interface StressTier {
    max: number;
    slogan: string;
    tone: StressTone;
}

export interface StressResult {
    score: number;
    tier: StressTier;
    factors: { key: string; label: string; score: number }[];
    unrated: number;
}

const LIGHT_CREDITS = 12;
const HEAVY_CREDITS = 30;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function creditsStress({ totalCredits }: StressContext): number {
    return clamp(((totalCredits - LIGHT_CREDITS) / (HEAVY_CREDITS - LIGHT_CREDITS)) * 100, 0, 100);
}

/** Ratings run 1 (hardest) to 5 (lightest), averaged by credits over the rated courses only. */
const ratingStress =
    (axis: Exclude<keyof CourseRating, 'gain'>) =>
    ({ courses }: StressContext): number | null => {
        const rated = courses.filter((c) => c.rating);
        if (rated.length === 0) return null;
        const totalCredits = rated.reduce((s, c) => s + c.credits, 0);
        // All rated courses being 0-credit would divide by zero; count them equally instead.
        const weightOf = (c: Course) => (totalCredits > 0 ? c.credits / totalCredits : 1 / rated.length);
        const avg = rated.reduce((s, c) => s + c.rating![axis] * weightOf(c), 0);
        return clamp(((5 - avg) / 4) * 100, 0, 100);
    };

export const STRESS_FACTORS: StressFactor[] = [
    { key: 'credits', label: '學分負擔', weight: 0.4, score: creditsStress },
    { key: 'difficulty', label: '難度', weight: 0.2, score: ratingStress('difficulty') },
    { key: 'homework', label: '作業壓力', weight: 0.2, score: ratingStress('homework') },
    { key: 'examProject', label: '考試/專案', weight: 0.2, score: ratingStress('examProject') },
];

/** Lowest first; a score belongs to the first tier whose max it does not exceed. */
export const STRESS_TIERS: StressTier[] = [
    { max: 15, slogan: 'WOW, so CHILL', tone: 'green' },
    { max: 30, slogan: '輕鬆愉快', tone: 'teal' },
    { max: 45, slogan: '穩穩的', tone: 'blue' },
    { max: 60, slogan: '有點硬', tone: 'amber' },
    { max: 100, slogan: '爆肝警報', tone: 'red' },
];

export function stressTier(score: number): StressTier {
    return STRESS_TIERS.find((t) => score <= t.max) ?? STRESS_TIERS[STRESS_TIERS.length - 1]!;
}

export function computeStress(ctx: StressContext): StressResult | null {
    if (ctx.courses.length === 0) return null;
    const scored = STRESS_FACTORS.flatMap((f) => {
        const score = f.score(ctx);
        return score === null ? [] : [{ factor: f, score }];
    });
    const totalWeight = scored.reduce((s, x) => s + x.factor.weight, 0);
    if (totalWeight <= 0) return null;
    const score = Math.round(scored.reduce((s, x) => s + x.score * x.factor.weight, 0) / totalWeight);
    return {
        score,
        tier: stressTier(score),
        factors: scored.map(({ factor, score: s }) => ({ key: factor.key, label: factor.label, score: Math.round(s) })),
        unrated: ctx.courses.filter((c) => !c.rating).length,
    };
}
