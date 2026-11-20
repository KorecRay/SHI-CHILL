import {
  COURSE_OUTCOMES,
  holdsFromOutcome,
  ENROLL_PHASES,
  STRATEGIES,
  type CourseOutcome,
  type EnrollCourseStatus,
  type EnrollPhase,
  type EnrollResponse,
  type EnrollResult,
  type EnrollStatus,
  type Strategy,
} from '../domain/enroll';
import { isRecord, request } from './client';

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined;

/** An unknown phase is treated as closed, so the submit button stays off rather than guessing. */
export const parsePhase = (v: unknown): EnrollPhase => oneOf(ENROLL_PHASES, v) ?? 'closed';
const parseStrategy = (v: unknown): Strategy | null => oneOf(STRATEGIES, v) ?? null;
/** Missing means not submitted yet; a string this client does not know is kept visible as 'unknown'. */
const parseOutcome = (v: unknown): CourseOutcome | 'unknown' | null =>
  v === null || v === undefined ? null : (oneOf(COURSE_OUTCOMES, v) ?? 'unknown');
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
const records = (v: unknown) => (Array.isArray(v) ? v.filter(isRecord) : []).filter((r) => typeof r.courseId === 'string');

export function parseEnrollStatus(v: unknown): EnrollStatus {
  const r = isRecord(v) ? v : {};
  return {
    phase: parsePhase(r.phase),
    courses: records(r.courses).map((c): EnrollCourseStatus => {
      const outcome = parseOutcome(c.outcome);
      return {
        courseId: c.courseId as string,
        strategy: parseStrategy(c.strategy),
        capacity: count(c.capacity),
        taken: count(c.taken),
        outcome,
        // Older servers list only saved-schedule courses and send neither flag.
        inSchedule: typeof c.inSchedule === 'boolean' ? c.inSchedule : true,
        held: typeof c.held === 'boolean' ? c.held : holdsFromOutcome(outcome),
      };
    }),
  };
}

export function parseEnrollResponse(v: unknown): EnrollResponse {
  const r = isRecord(v) ? v : {};
  return {
    phase: parsePhase(r.phase),
    submittedAt: count(r.submittedAt),
    results: records(r.results).map(
      (c): EnrollResult => ({
        courseId: c.courseId as string,
        name: typeof c.name === 'string' ? c.name : '',
        strategy: parseStrategy(c.strategy),
        outcome: parseOutcome(c.outcome) ?? 'unknown',
      }),
    ),
  };
}

export async function getEnrollStatus(semester: string): Promise<EnrollStatus> {
  return parseEnrollStatus(await request('GET', '/api/enroll/status', { query: { semester } }));
}

export async function submitEnroll(semester: string): Promise<EnrollResponse> {
  return parseEnrollResponse(await request('POST', '/api/enroll', { body: { semester } }));
}

export interface LiveSeats {
  courseId: string;
  capacity: number;
  /** fcfs: seats taken including pre-enrolled; lottery: excludes pre-enrolled. */
  taken: number;
  lotteryEntries: number;
  /** Optional until the endpoint sends it; null means infer from lotteryEntries. */
  strategy: Strategy | null;
}

export const parseLiveSeats = (v: unknown): LiveSeats[] =>
  records(v).map((c) => ({
    courseId: c.courseId as string,
    capacity: count(c.capacity),
    taken: count(c.taken),
    lotteryEntries: count(c.lotteryEntries),
    strategy: parseStrategy(c.strategy),
  }));

export const isLotterySeats = (s: LiveSeats) => (s.strategy ?? (s.lotteryEntries > 0 ? 'lottery' : 'fcfs')) === 'lottery';

/** Public: no login needed. Courses the server does not know are left out of the result. */
export async function getLiveSeats(semester: string, ids: string[]): Promise<LiveSeats[]> {
  if (ids.length === 0) return [];
  return parseLiveSeats(await request('GET', '/api/enroll/seats', { query: { semester, ids: ids.join(',') } }));
}

export const LIVE_SEATS_INTERVAL_MS = 15_000;

export type PollResult<T> = { ok: true; data: T } | { ok: false; error: unknown };

/**
 * Loads now, then again intervalMs after each load settles, so requests never overlap.
 * The returned stop() also drops a load still in flight.
 */
export function poll<T>(load: () => Promise<T>, onResult: (r: PollResult<T>) => void, intervalMs = LIVE_SEATS_INTERVAL_MS): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const tick = async () => {
    let r: PollResult<T>;
    try {
      r = { ok: true, data: await load() };
    } catch (error) {
      r = { ok: false, error };
    }
    if (stopped) return;
    onResult(r);
    timer = setTimeout(() => void tick(), intervalMs);
  };
  void tick();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
