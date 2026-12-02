import type { CreditCategory } from './types';

export interface CategoryStyle {
    label: CreditCategory;
    badge: string;
    stat: string;
    statDot: string;
    block: string;
    pillActive: string;
}

export const CATEGORIES: Record<CreditCategory, CategoryStyle> = {
    必修: {
        label: '必修',
        badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
        stat: 'text-rose-600 dark:text-rose-400',
        statDot: 'bg-rose-500',
        block: 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-950 dark:text-rose-100 border-rose-500',
        pillActive: 'text-rose-600 dark:text-rose-400',
    },
    選修: {
        label: '選修',
        badge: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
        stat: 'text-blue-600 dark:text-blue-400',
        statDot: 'bg-blue-500',
        block: 'bg-blue-500/15 dark:bg-blue-500/20 text-blue-950 dark:text-blue-100 border-blue-500',
        pillActive: 'text-blue-600 dark:text-blue-400',
    },
    通識: {
        label: '通識',
        badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
        stat: 'text-emerald-600 dark:text-emerald-400',
        statDot: 'bg-emerald-500',
        block: 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-950 dark:text-emerald-100 border-emerald-500',
        pillActive: 'text-emerald-600 dark:text-emerald-400',
    },
    共同: {
        label: '共同',
        badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-400',
        stat: 'text-violet-600 dark:text-violet-400',
        statDot: 'bg-violet-500',
        block: 'bg-violet-500/15 dark:bg-violet-500/20 text-violet-950 dark:text-violet-100 border-violet-500',
        pillActive: 'text-violet-600 dark:text-violet-400',
    },
    體育: {
        label: '體育',
        badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
        stat: 'text-amber-600 dark:text-amber-400',
        statDot: 'bg-amber-500',
        block: 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-950 dark:text-amber-100 border-amber-500',
        pillActive: 'text-amber-600 dark:text-amber-400',
    },
    外系: {
        label: '外系',
        badge: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
        stat: 'text-slate-700 dark:text-slate-300',
        statDot: 'bg-slate-500',
        block: 'bg-slate-500/15 dark:bg-slate-400/20 text-slate-900 dark:text-slate-100 border-slate-500',
        pillActive: 'text-slate-700 dark:text-slate-300',
    },
};

/** Settings.colorMode indexes this list; each entry maps a course category to the block style. */
export const COLOR_MODES: { label: string; pick: (c: CreditCategory) => CategoryStyle }[] = [
    { label: '依課程分類配色', pick: (c) => CATEGORIES[c] },
    { label: '單色', pick: () => CATEGORIES['選修'] },
];
