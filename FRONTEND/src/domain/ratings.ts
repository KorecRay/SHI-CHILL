import type { CourseRating } from './types';

export const RATING_MIN = 1;
export const RATING_MAX = 5;

export const RATING_AXES = [
    { key: 'difficulty', label: '難度' },
    { key: 'homework', label: '作業' },
    { key: 'examProject', label: '考試/專案' },
    { key: 'gain', label: '收穫' },
] as const satisfies readonly { key: keyof CourseRating; label: string }[];

export const formatScore = (score: number) => score.toFixed(1);

export const scorePercent = (score: number) => ((score - RATING_MIN) / (RATING_MAX - RATING_MIN)) * 100;
