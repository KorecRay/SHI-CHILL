import { CREDIT_MAX, CREDIT_MIN, creditLoad } from './credits';
import { PERIODS, dayLabel } from './periods';
import type { Course, Day, Period } from './types';

export type AlertLevel = 'warning' | 'caution' | 'advisory';

export interface ScheduleAlert {
    id: string;
    level: AlertLevel;
    title: string;
    detail?: string;
}

export interface AlertContext {
    courses: Course[];
    totalCredits: number;
    holdingCount: number;
}

export interface AlertRule {
    key: string;
    check: (ctx: AlertContext) => ScheduleAlert[];
}

const LEVEL_ORDER: Record<AlertLevel, number> = { warning: 0, caution: 1, advisory: 2 };
const EARLY_PERIODS: ReadonlySet<Period> = new Set(['0', '1']);
const EVENING_PERIODS: ReadonlySet<Period> = new Set(['A', 'B', 'C', 'D']);
const FULL_DAY_PERIODS = 8;

const weekday = (d: Day) => `週${dayLabel(d)}`;

/** Distinct periods per day; two courses in the same slot count once. */
function periodsByDay(courses: Course[]): Map<Day, Set<Period>> {
    const byDay = new Map<Day, Set<Period>>();
    for (const c of courses) {
        for (const s of c.timeSlots) {
            const set = byDay.get(s.day) ?? new Set<Period>();
            set.add(s.period);
            byDay.set(s.day, set);
        }
    }
    return new Map([...byDay].sort(([a], [b]) => a - b));
}

const latestPeriod = (periods: Set<Period>) => {
    const used = PERIODS.filter((p) => periods.has(p.id));
    return used[used.length - 1];
};

export const ALERT_RULES: AlertRule[] = [
    {
        key: 'overload',
        check: ({ totalCredits }) =>
            creditLoad(totalCredits) === 'over'
                ? [{ id: 'overload', level: 'warning', title: '超修', detail: `高於 ${CREDIT_MAX} 學分` }]
                : [],
    },
    {
        key: 'underload',
        check: ({ totalCredits }) =>
            totalCredits > 0 && creditLoad(totalCredits) === 'under'
                ? [{ id: 'underload', level: 'caution', title: '低修', detail: `少於 ${CREDIT_MIN} 學分` }]
                : [],
    },
    {
        key: 'early',
        check: ({ courses }) => {
            const days = [...periodsByDay(courses)]
                .filter(([, periods]) => [...periods].some((p) => EARLY_PERIODS.has(p)))
                .map(([day]) => weekday(day));
            return days.length > 0 ? [{ id: 'early', level: 'caution', title: '早八', detail: days.join('、') }] : [];
        },
    },
    {
        key: 'full-day',
        check: ({ courses }) =>
            [...periodsByDay(courses)]
                .filter(([, periods]) => periods.size >= FULL_DAY_PERIODS)
                .map(([day, periods]) => ({
                    id: `full-day-${day}`,
                    level: 'caution',
                    title: `${weekday(day)}滿堂`,
                    detail: `${periods.size} 節`,
                })),
    },
    {
        key: 'evening',
        check: ({ courses }) => {
            const ends = [...periodsByDay(courses)]
                .filter(([, periods]) => [...periods].some((p) => EVENING_PERIODS.has(p)))
                .map(([day, periods]) => `${weekday(day)}到 ${latestPeriod(periods)?.end}`);
            return ends.length > 0 ? [{ id: 'evening', level: 'advisory', title: '晚課', detail: ends.join('、') }] : [];
        },
    },
    {
        key: 'unscheduled',
        check: ({ courses }) => {
            const floating = courses.filter((c) => c.timeSlots.length === 0);
            return floating.length > 0
                ? [
                      {
                          id: 'unscheduled',
                          level: 'advisory',
                          title: `${floating.length} 門課沒有固定時間`,
                          detail: floating.map((c) => c.name).join('、'),
                      },
                  ]
                : [];
        },
    },
    {
        key: 'holding',
        check: ({ holdingCount }) =>
            holdingCount > 0 ? [{ id: 'holding', level: 'advisory', title: `${holdingCount} 門暫存課尚未排入` }] : [],
    },
];

/** Every rule's alerts, warning → caution → advisory; within a level, rule order is kept (sort is stable). */
export function collectAlerts(ctx: AlertContext): ScheduleAlert[] {
    return ALERT_RULES.flatMap((rule) => rule.check(ctx)).sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}
