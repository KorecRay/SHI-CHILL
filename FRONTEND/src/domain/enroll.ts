import { overlapPairs, toGridBlocks } from './blocks';
import type { Course } from './types';
export const ENROLL_PHASES = ['closed', 'phase1', 'lottery', 'phase2'] as const;
export type EnrollPhase = (typeof ENROLL_PHASES)[number];
/** Only these phases accept a submit. */
export const isOpenPhase = (p: EnrollPhase) => p === 'phase1' || p === 'phase2';

export const STRATEGIES = ['fcfs', 'lottery'] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const COURSE_OUTCOMES = [
    'enrolled',
    'full',
    'lottery_registered',
    'already_enrolled',
    'already_registered',
    'not_open',
    'not_found',
    'dropped',
    'conflict',
] as const;
export type CourseOutcome = (typeof COURSE_OUTCOMES)[number];

/** What a row shows: a server outcome, `unsent` before the first submit, or `unknown` for an outcome this client does not know yet. */
export type RowStatus = CourseOutcome | 'unsent' | 'unknown';

export interface EnrollCourseStatus {
    courseId: string;
    strategy: Strategy | null;
    capacity: number;
    taken: number;
    outcome: CourseOutcome | 'unknown' | null;
    /** In the schedule saved on the server. */
    inSchedule: boolean;
    /** Holds a seat or a lottery entry in this course on the server. */
    held: boolean;
}

export interface EnrollStatus {
    phase: EnrollPhase;
    courses: EnrollCourseStatus[];
    /** Epoch ms when this student may submit again; null when not cooling down. */
    cooldownUntil: number | null;
}

export interface EnrollResult {
    courseId: string;
    name: string;
    strategy: Strategy | null;
    outcome: CourseOutcome | 'unknown';
}

export interface EnrollResponse {
    phase: EnrollPhase;
    submittedAt: number;
    results: EnrollResult[];
}

export const PHASE_VIEW: Record<EnrollPhase, { label: string; rule: string; banner: string; dot: string }> = {
    closed: {
        label: '尚未開放選課',
        rule: '開放後才能送出，可以先在「排課」把課表排好。',
        banner: 'border-slate-900/[0.12] bg-slate-900/[0.05] text-slate-800 dark:border-white/10 dark:bg-white/[0.05] dark:text-neutral-300',
        dot: 'bg-slate-500',
    },
    phase1: {
        label: '第一階段選課中',
        rule: '必修、選修、共同先搶先贏；通識、體育登記抽籤。送出時會一次送出已存課表上的所有課。',
        banner: 'border-blue-500/25 bg-blue-500/[0.08] text-blue-800 dark:text-blue-200',
        dot: 'bg-blue-500',
    },
    lottery: {
        label: '抽籤作業中',
        rule: '抽籤期間暫停送出，結果公布後再進行第二階段加退選。',
        banner: 'border-violet-500/25 bg-violet-500/[0.08] text-violet-800 dark:text-violet-200',
        dot: 'bg-violet-500',
    },
    phase2: {
        label: '第二階段加退選中',
        rule: '所有課程都是先搶先贏。',
        banner: 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-200',
        dot: 'bg-emerald-500',
    },
};

export const STRATEGY_LABEL: Record<Strategy, string> = { fcfs: '先搶', lottery: '抽籤' };

const GRAY = 'bg-slate-900/[0.08] text-slate-700 dark:bg-white/10 dark:text-neutral-400';
const GREEN = 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400';
const RED = 'bg-rose-500/15 text-rose-800 dark:text-rose-400';
const BLUE = 'bg-blue-500/15 text-blue-800 dark:text-blue-400';
const AMBER = 'bg-amber-500/15 text-amber-800 dark:text-amber-400';

export const STATUS_VIEW: Record<RowStatus, { label: string; note?: string; tone: string }> = {
    unsent: { label: '未送出', tone: GRAY },
    enrolled: { label: '搶到', tone: GREEN },
    full: { label: '額滿', tone: RED },
    lottery_registered: { label: '已登記抽籤', tone: BLUE },
    already_enrolled: { label: '搶到', note: '先前已處理', tone: GREEN },
    already_registered: { label: '已登記抽籤', note: '先前已處理', tone: BLUE },
    not_open: { label: '尚未開放', tone: GRAY },
    not_found: { label: '查無此課', tone: AMBER },
    dropped: { label: '已退選', tone: GRAY },
    conflict: { label: '衝堂未選上', tone: AMBER },
    unknown: { label: '狀態不明', tone: AMBER },
};

export const rowStatus = (outcome: CourseOutcome | 'unknown' | null): RowStatus => outcome ?? 'unsent';

/** Seats still open; `taken` includes pre-enrolled students, so it can exceed capacity. */
export const seatsLeft = (c: Pick<EnrollCourseStatus, 'capacity' | 'taken'>) => Math.max(0, c.capacity - c.taken);

/** Outcomes that mean the server holds a seat or lottery entry; only used when the server does not send `held`. */
const HOLDING: ReadonlySet<RowStatus> = new Set(['enrolled', 'already_enrolled', 'lottery_registered', 'already_registered']);
export const holdsFromOutcome = (outcome: CourseOutcome | 'unknown' | null) => HOLDING.has(rowStatus(outcome));

/** A first-come course with no seat left that this student does not already hold; shown before submitting, the server still decides. */
export const isFullForMe = (c: Pick<EnrollCourseStatus, 'strategy' | 'capacity' | 'taken'>, held: boolean) =>
    c.strategy === 'fcfs' && c.taken >= c.capacity && !held;

/** Like a git diff: `add` = in the schedule but not held on the server, `drop` = held but no longer in the schedule. */
export type PendingChange = 'add' | 'drop' | null;

export interface EnrollRow {
    courseId: string;
    inSchedule: boolean;
    held: boolean;
    lastOutcome: CourseOutcome | 'unknown' | null;
    change: PendingChange;
    strategy: Strategy | null;
    /** null while the server has not reported this course yet (added to the schedule after the last fetch). */
    capacity: number | null;
    taken: number | null;
}

/**
 * Compares the live schedule with what the server holds. Schedule order first, then held courses no longer scheduled.
 * Courses neither scheduled nor held are left out.
 */
export function diffEnrollment(scheduleIds: readonly string[], status: EnrollStatus | null): EnrollRow[] {
    const byId = new Map((status?.courses ?? []).map((c) => [c.courseId, c]));
    const scheduled = new Set(scheduleIds);
    const row = (courseId: string, inSchedule: boolean): EnrollRow => {
        const c = byId.get(courseId);
        const held = c?.held ?? false;
        return {
            courseId,
            inSchedule,
            held,
            lastOutcome: c?.outcome ?? null,
            change: inSchedule && !held ? 'add' : !inSchedule && held ? 'drop' : null,
            strategy: c?.strategy ?? null,
            capacity: c ? c.capacity : null,
            taken: c ? c.taken : null,
        };
    };
    return [
        ...[...scheduled].map((id) => row(id, true)),
        ...[...byId.values()].filter((c) => c.held && !scheduled.has(c.courseId)).map((c) => row(c.courseId, false)),
    ];
}

/** Whole seconds left until `until`, rounded up so the countdown never shows 0 while still blocked; 0 when free. */
export const cooldownLeft = (until: number | null, now: number) => (until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000)));

/** 「X 分 Y 秒」, or just 「Y 秒」 under a minute. */
export const formatCooldown = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
};

export const RESULT_OUTCOMES = ['enrolled', 'won', 'lost', 'pending', 'conflict'] as const;
/** Per course in the results tab; `pending` = registered for a lottery that has not been drawn. */
export type ResultOutcome = (typeof RESULT_OUTCOMES)[number];

export interface EnrollResultRow {
    courseId: string;
    code: string;
    name: string;
    kind: Strategy;
    /** 'unknown' keeps a value this client does not know visible instead of dropping the row. */
    outcome: ResultOutcome | 'unknown';
}

export interface EnrollResults {
    phase: EnrollPhase;
    /** When the lottery was drawn; null before the draw. */
    drawnAt: number | null;
    items: EnrollResultRow[];
}

export const RESULT_VIEW: Record<ResultOutcome | 'unknown', { label: string; tone: string }> = {
    enrolled: { label: '已選上', tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
    won: { label: '中籤', tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
    lost: { label: '未中籤', tone: 'bg-rose-500/10 text-rose-700 dark:text-rose-400' },
    pending: { label: '等待開獎', tone: 'bg-blue-500/10 text-blue-700 dark:text-blue-400' },
    conflict: { label: '衝堂未選上', tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
    unknown: { label: '狀態不明', tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
};

/** A lottery course that lost its slot to a higher-priority course reads differently from a first-come one. */
export const resultView = (r: Pick<EnrollResultRow, 'kind' | 'outcome'>) =>
    r.outcome === 'conflict' && r.kind === 'lottery' ? { ...RESULT_VIEW.conflict, label: '因衝堂未分配' } : RESULT_VIEW[r.outcome];

/** Priority when scheduled courses overlap: first-come (必修、選修、共同) > 體育 > 通識. */
export const OVERLAP_PRIORITY_NOTE = '時間重疊的課依優先順序處理：先搶先贏（必修、選修、共同）> 體育 > 通識。';

/**
 * Orders rows so courses whose times overlap sit together (each right after the first of its group), and lists
 * the overlapping course ids per row. Rows without known times keep their place.
 */
export function groupOverlaps<T extends { courseId: string }>(rows: readonly T[], courses: readonly Course[]): { rows: T[]; overlapsOf: Record<string, string[]> } {
    const overlapsOf: Record<string, string[]> = {};
    for (const [a, b] of overlapPairs(toGridBlocks([...courses]))) {
        (overlapsOf[a.id] ??= []).push(b.id);
        (overlapsOf[b.id] ??= []).push(a.id);
    }
    const byId = new Map(rows.map((r) => [r.courseId, r]));
    const out: T[] = [];
    const placed = new Set<string>();
    const place = (r: T) => {
        if (placed.has(r.courseId)) return;
        placed.add(r.courseId);
        out.push(r);
        for (const id of overlapsOf[r.courseId] ?? []) {
            const partner = byId.get(id);
            if (partner) place(partner);
        }
    };
    rows.forEach(place);
    return { rows: out, overlapsOf };
}
