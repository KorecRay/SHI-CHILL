import { CREDIT_CATEGORIES, type Course, type CreditCategory } from './types';

export function classify(course: Course, majorDept: string): CreditCategory {
    if (course.type === '通識') return '通識';
    if (course.type === '體育') return '體育';
    if (course.type === '共同') return '共同';
    if (course.dept !== majorDept) return '外系';
    if (course.type === '必修') return '必修';
    return '選修';
}

export interface CreditSummary {
    total: number;
    byCategory: Record<CreditCategory, number>;
}

export function computeCredits(courses: Course[], majorDept: string): CreditSummary {
    const byCategory = Object.fromEntries(CREDIT_CATEGORIES.map((c) => [c, 0])) as Record<CreditCategory, number>;
    let total = 0;
    for (const c of courses) {
        byCategory[classify(c, majorDept)] += c.credits;
        total += c.credits;
    }
    return { total, byCategory };
}

export const CREDIT_MIN = 16;
export const CREDIT_MAX = 27;

export type CreditLoad = 'under' | 'normal' | 'over';

export function creditLoad(total: number): CreditLoad {
    if (total < CREDIT_MIN) return 'under';
    if (total > CREDIT_MAX) return 'over';
    return 'normal';
}
