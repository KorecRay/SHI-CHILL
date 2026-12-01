import { PERIOD_IDS, type Day, type Period } from './types';

export const PERIODS: { id: Period; start: string; end: string }[] = [
    { id: '0', start: '07:10', end: '08:00' },
    { id: '1', start: '08:10', end: '09:00' },
    { id: '2', start: '09:10', end: '10:00' },
    { id: '3', start: '10:20', end: '11:10' },
    { id: '4', start: '11:20', end: '12:10' },
    { id: '5', start: '12:20', end: '13:10' },
    { id: '6', start: '13:20', end: '14:10' },
    { id: '7', start: '14:20', end: '15:10' },
    { id: '8', start: '15:30', end: '16:20' },
    { id: '9', start: '16:30', end: '17:20' },
    { id: '10', start: '17:30', end: '18:20' },
    { id: 'A', start: '18:40', end: '19:30' },
    { id: 'B', start: '19:35', end: '20:25' },
    { id: 'C', start: '20:30', end: '21:20' },
    { id: 'D', start: '21:25', end: '22:15' },
];

export const DAYS: { id: Day; label: string }[] = [
    { id: 1, label: '一' },
    { id: 2, label: '二' },
    { id: 3, label: '三' },
    { id: 4, label: '四' },
    { id: 5, label: '五' },
    { id: 6, label: '六' },
];

export function periodIndex(p: Period): number {
    return PERIODS.findIndex((x) => x.id === p);
}

const toMinutes = (hhmm: string) => {
    const [h = '0', m = '0'] = hhmm.split(':');
    return Number.parseInt(h, 10) * 60 + Number.parseInt(m, 10);
};

/** Minutes from the end of period `fromIdx` to the start of period `toIdx` (indices into PERIODS). */
export function gapMinutes(fromIdx: number, toIdx: number): number {
    return toMinutes(PERIODS[toIdx]!.start) - toMinutes(PERIODS[fromIdx]!.end);
}

export function dayLabel(d: Day): string {
    return DAYS.find((x) => x.id === d)?.label ?? String(d);
}

/**
 * Parses the `period` query value, e.g. "A,1,2,1" -> ['1', '2', 'A'] (deduped, in PERIOD_IDS order).
 * Empty or missing means no period filter ([]); any unknown id makes the whole value invalid (null).
 */
export function parsePeriodList(raw: string | null | undefined): Period[] | null {
    const parts = (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.some((p) => !(PERIOD_IDS as readonly string[]).includes(p))) return null;
    return PERIOD_IDS.filter((id) => parts.includes(id));
}
