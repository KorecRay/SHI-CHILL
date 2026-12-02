/** closed: no enrolment; phase1: first come + lottery sign-up; lottery: draw in progress; phase2: add/drop, all first come. */
export const ENROLL_PHASES = ['closed', 'phase1', 'lottery', 'phase2'] as const;
export type EnrollPhase = (typeof ENROLL_PHASES)[number];
/** The only phases in which a submission does anything. */
export type OpenPhase = 'phase1' | 'phase2';
export const isOpenPhase = (p: EnrollPhase): p is OpenPhase => p === 'phase1' || p === 'phase2';
export type Strategy = 'fcfs' | 'lottery';

/** Matches course_view_<semester>.category. */
export const CATEGORIES = ['必修', '選修', '通識', '體育', '共同'] as const;
export type Category = (typeof CATEGORIES)[number];

export const parsePhase = (v: unknown): EnrollPhase | null => ENROLL_PHASES.find((p) => p === v) ?? null;
export const parseCategory = (v: unknown): Category | null => CATEGORIES.find((c) => c === v) ?? null;

/** Phase 2 only needs this table changed, not the allocation flow. */
export const STRATEGY: Record<OpenPhase, Record<Category, Strategy>> = {
    phase1: { 必修: 'fcfs', 選修: 'fcfs', 通識: 'lottery', 體育: 'lottery', 共同: 'fcfs' },
    phase2: { 必修: 'fcfs', 選修: 'fcfs', 通識: 'fcfs', 體育: 'fcfs', 共同: 'fcfs' },
};

export const strategyFor = (phase: EnrollPhase, category: Category): Strategy | null =>
    isOpenPhase(phase) ? STRATEGY[phase][category] : null;

export interface CourseRow {
    courseId: string;
    name: string;
    category: Category;
    department: string;
    /** limit_count; <= 0 means no seats can be taken. */
    capacity: number;
    /** Seats held for the course's own department. Not in the course data yet, so the Worker leaves it out (0). */
    reservedSeats?: number;
    /** From course_slots; left out means the course is never checked for overlaps. */
    slots?: Slot[];
}

/** One class period, as in course_slots: day 1-7, period like '3' or 'A'. */
export interface Slot {
    day: number;
    period: string;
}

export const slotKey = (s: Slot): string => `${s.day}-${s.period}`;

export const overlaps = (a: readonly Slot[], taken: ReadonlySet<string>): boolean => a.some((s) => taken.has(slotKey(s)));

/** Reserved seats only apply to 必修 in phase 1, and never exceed capacity. */
export function reservedSeats(phase: EnrollPhase, category: Category, course: Pick<CourseRow, 'capacity' | 'reservedSeats'>): number {
    if (phase !== 'phase1' || category !== '必修') return 0;
    return Math.max(0, Math.min(course.reservedSeats ?? 0, course.capacity));
}

export interface Submission {
    requestId: string;
    userId: string;
    /** users.major_dept; equal to a course's department means the user may take its reserved seats. */
    majorDept: string;
    /** Date.now() in the Worker when the request arrived; the order of service. */
    ts: number;
    courses: CourseRow[];
}

export type CourseOutcome =
    | 'enrolled'
    | 'full'
    | 'lottery_registered'
    | 'already_enrolled'
    | 'already_registered'
    | 'not_open'
    | 'not_found'
    /** Held before, no longer in the submitted schedule: the seat or lottery entry was released. */
    | 'dropped'
    /** First come only: overlaps a first-come seat held or taken earlier in this submission, so no seat was taken. */
    | 'conflict';

/** What a user currently holds in the DO: a first-come seat or a lottery entry. full_marks are not holdings. */
export interface Holding {
    courseId: string;
    kind: 'seat' | 'lottery';
}

/** What submit() answers: the per-course results, or when the user may submit again if still cooling down. */
export type SubmitResult = CourseResult[] | { cooldownUntil: number };

export interface CourseResult {
    courseId: string;
    name: string;
    strategy: Strategy | null;
    outcome: CourseOutcome;
}

export interface EnrollResponse {
    phase: EnrollPhase;
    submittedAt: number;
    results: CourseResult[];
}

export interface CourseStatus {
    courseId: string;
    /** fcfs: seats taken; lottery: entries registered. */
    taken: number;
    /** This user's standing for the course; null when they never submitted it. */
    outcome: CourseOutcome | null;
}

export interface EnrollStatus {
    phase: EnrollPhase;
    courses: CourseStatus[];
    /** When this user may submit again; null when not cooling down. */
    cooldownUntil: number | null;
}
