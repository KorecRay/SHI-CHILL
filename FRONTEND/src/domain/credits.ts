import { CREDIT_CATEGORIES, type Course, type CreditCategory } from './types';

/** Courses another department offers that the school counts as 必修 for these majors, keyed by course code. */
const CROSS_DEPT_REQUIRED: Record<string, ReadonlySet<string>> = {
    // 微積分乙（一）: the prerequisite for (二), so it is fixed as the required pick of the 5-choose-4 math block.
    MAU0180: new Set([
        '物理系（學）',
        '化學系（學）',
        '地科系（學）',
        '資工系（學）',
        '機電系（學）',
        '電機系（學）',
        '車能學位學程（學）',
        '工教系（學）',
        '光電學位學程（學）',
    ]),
};

export function classify(course: Course, majorDept: string): CreditCategory {
    if (course.type === '通識') return '通識';
    if (course.type === '體育') return '體育';
    if (course.type === '共同') return '共同';
    if (CROSS_DEPT_REQUIRED[course.code]?.has(majorDept)) return '必修';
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
