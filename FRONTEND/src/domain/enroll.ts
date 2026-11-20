export const ENROLL_PHASES = ['closed', 'phase1', 'phase2'] as const;
export type EnrollPhase = (typeof ENROLL_PHASES)[number];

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
}

export interface EnrollStatus {
  phase: EnrollPhase;
  courses: EnrollCourseStatus[];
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
    banner: 'border-black/[0.06] bg-black/[0.03] text-slate-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-neutral-300',
    dot: 'bg-slate-400',
  },
  phase1: {
    label: '第一階段選課中',
    rule: '必修、選修、共同先搶先贏；通識、體育登記抽籤。送出時會一次送出已存課表上的所有課。',
    banner: 'border-blue-500/25 bg-blue-500/[0.08] text-blue-800 dark:text-blue-200',
    dot: 'bg-blue-500',
  },
  phase2: {
    label: '第二階段加退選中',
    rule: '所有課程都是先搶先贏。',
    banner: 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-200',
    dot: 'bg-emerald-500',
  },
};

export const STRATEGY_LABEL: Record<Strategy, string> = { fcfs: '先搶', lottery: '抽籤' };

const GRAY = 'bg-black/[0.05] text-slate-600 dark:bg-white/10 dark:text-neutral-400';
const GREEN = 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
const RED = 'bg-rose-500/10 text-rose-700 dark:text-rose-400';
const BLUE = 'bg-blue-500/10 text-blue-700 dark:text-blue-400';
const AMBER = 'bg-amber-500/10 text-amber-700 dark:text-amber-400';

export const STATUS_VIEW: Record<RowStatus, { label: string; note?: string; tone: string }> = {
  unsent: { label: '未送出', tone: GRAY },
  enrolled: { label: '搶到', tone: GREEN },
  full: { label: '額滿', tone: RED },
  lottery_registered: { label: '已登記抽籤', tone: BLUE },
  already_enrolled: { label: '搶到', note: '先前已處理', tone: GREEN },
  already_registered: { label: '已登記抽籤', note: '先前已處理', tone: BLUE },
  not_open: { label: '尚未開放', tone: GRAY },
  not_found: { label: '查無此課', tone: AMBER },
  unknown: { label: '狀態不明', tone: AMBER },
};

export const rowStatus = (outcome: CourseOutcome | 'unknown' | null): RowStatus => outcome ?? 'unsent';

/** Seats still open; `taken` includes pre-enrolled students, so it can exceed capacity. */
export const seatsLeft = (c: Pick<EnrollCourseStatus, 'capacity' | 'taken'>) => Math.max(0, c.capacity - c.taken);

const HOLDS_SEAT: ReadonlySet<RowStatus> = new Set(['enrolled', 'already_enrolled']);

/** A first-come course with no seat left that this student does not already hold; shown before submitting, the server still decides. */
export const isFullForMe = (c: Pick<EnrollCourseStatus, 'strategy' | 'capacity' | 'taken'>, outcome: CourseOutcome | 'unknown' | null) =>
  c.strategy === 'fcfs' && c.taken >= c.capacity && !HOLDS_SEAT.has(rowStatus(outcome));
