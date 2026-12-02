import { withoutOverlaps } from './blocks';
import type { Course, CourseRating } from './types';

export interface StressContext {
    courses: Course[];
    totalCredits: number;
}

export interface StressFactor {
    key: string;
    label: string;
    /** 0–100, higher is more stress; null when there is no data, and the factor is left out. */
    score: (ctx: StressContext) => number | null;
}

export type StressTone = 'blue' | 'green' | 'amber' | 'red';

export interface StressTier {
    /** Exclusive upper bound. */
    below: number;
    slogan: string;
    tone: StressTone;
}

export interface StressResult {
    score: number;
    tier: StressTier;
    factors: { key: string; label: string; score: number }[];
    unrated: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Credit load → stress (0–100), as [credits, stress] points in ascending credits.
 * Straight lines join the points; below the first or above the last, the end value holds.
 * Edit the points to retune: 17–21 credits is 40–60, 21–26 is 60–80, and above 26 is past 80.
 */
export const CREDIT_STRESS_CURVE: readonly (readonly [credits: number, stress: number])[] = [
    [12, 0],
    [17, 40],
    [21, 60],
    [26, 80],
    [30, 100],
];

export function creditStress(credits: number): number {
    const first = CREDIT_STRESS_CURVE[0]!;
    const last = CREDIT_STRESS_CURVE[CREDIT_STRESS_CURVE.length - 1]!;
    if (credits <= first[0]) return first[1];
    if (credits >= last[0]) return last[1];
    const i = CREDIT_STRESS_CURVE.findIndex(([c]) => c >= credits);
    const [c0, s0] = CREDIT_STRESS_CURVE[i - 1]!;
    const [c1, s1] = CREDIT_STRESS_CURVE[i]!;
    return s0 + ((credits - c0) / (c1 - c0)) * (s1 - s0);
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

const CREDITS_FACTOR: StressFactor = { key: 'credits', label: '學分負擔', score: ({ totalCredits }) => creditStress(totalCredits) };

const RATING_FACTORS: StressFactor[] = [
    { key: 'difficulty', label: '難度', score: ratingStress('difficulty') },
    { key: 'homework', label: '作業壓力', score: ratingStress('homework') },
    { key: 'examProject', label: '考試/專案', score: ratingStress('examProject') },
];

/**
 * Credits set the score; the rating axes, averaged, only nudge it away from their midpoint of 50.
 * Harder than average adds up to harder × 50 (+15); easier subtracts up to easier × 50 (−7.5),
 * kept small because a heavy load is tiring even when every course is easy.
 */
export const RATING_NUDGE = { harder: 0.3, easier: 0.15 };

/** Below this many credits the score is held under the first tier, so a light load always reads as too chill. */
export const CHILL_BELOW_CREDITS = 17;

/** Lowest first; a score belongs to the first tier it is below. */
export const STRESS_TIERS: StressTier[] = [
    { below: 40, slogan: '你過於CHILL了', tone: 'blue' },
    { below: 60, slogan: '輕鬆', tone: 'green' },
    { below: 80, slogan: '有點硬', tone: 'amber' },
    { below: Infinity, slogan: '很硬', tone: 'red' },
];

export function stressTier(score: number): StressTier {
    return STRESS_TIERS.find((t) => score < t.below) ?? STRESS_TIERS[STRESS_TIERS.length - 1]!;
}

export function computeStress(input: StressContext): StressResult | null {
    if (input.courses.length === 0) return null;
    // Overlapping courses count once (the first): the later ones' credits and ratings are left out.
    const kept = withoutOverlaps(input.courses);
    const droppedCredits = input.courses.filter((c) => !kept.includes(c)).reduce((n, c) => n + c.credits, 0);
    const ctx: StressContext = { ...input, courses: kept, totalCredits: input.totalCredits - droppedCredits };
    const base = creditStress(ctx.totalCredits);
    const ratings = RATING_FACTORS.flatMap((f) => {
        const score = f.score(ctx);
        return score === null ? [] : [{ factor: f, score }];
    });
    const avg = ratings.length > 0 ? ratings.reduce((s, r) => s + r.score, 0) / ratings.length : 50;
    const nudge = (avg - 50) * (avg >= 50 ? RATING_NUDGE.harder : RATING_NUDGE.easier);
    const ceiling = ctx.totalCredits < CHILL_BELOW_CREDITS ? STRESS_TIERS[0]!.below - 1 : 100;
    const score = Math.round(clamp(base + nudge, 0, ceiling));
    return {
        score,
        tier: stressTier(score),
        factors: [{ factor: CREDITS_FACTOR, score: base }, ...ratings].map(({ factor, score: s }) => ({
            key: factor.key,
            label: factor.label,
            score: Math.round(s),
        })),
        unrated: ctx.courses.filter((c) => !c.rating).length,
    };
}
