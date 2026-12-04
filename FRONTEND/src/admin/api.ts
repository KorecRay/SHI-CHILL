import { isRecord, request } from '../api/client';
import { parsePhase, parseTimestamp } from '../api/enroll';
import type { EnrollPhase } from '../domain/enroll';
import { isEnrollPhase } from './phases';

export type RosterKind = 'fcfs' | 'lottery';

export interface Admin {
  id: string;
  username: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}

/** In-memory counters in the enrolment DO; they reset when the server restarts. */
export interface LoadStats {
  queued: number;
  accepted1m: number;
  accepted5m: number;
  cooldownRejected5m: number;
  avgDecideMs5m: number | null;
}

export interface LotteryDraw {
  drawId: string;
  drawnAt: number;
  courses: number;
  entries: number;
  winners: number;
}

/** What POST /lottery/draw answers: the draw's counts, without a time (GET /lottery has it). */
export type DrawResult = Omit<LotteryDraw, 'drawnAt'>;

export interface Overview {
  phase: EnrollPhase;
  cooldownMinutes: number;
  submittedUsers: number;
  seats: number;
  lotteryEntries: number;
  lotteryCourses: number;
  load: LoadStats;
  /** null until the lottery has been drawn this semester. */
  lottery: LotteryDraw | null;
}

export interface AdminCourse {
  /** Serial number used by the API (開課序號). */
  courseId: string;
  code: string;
  serial: string;
  name: string;
  dept: string;
  count: number;
  capacity: number;
}

export interface RosterRow {
  userId: string;
  /** Empty for a student the server has not backfilled yet. */
  studentId: string;
  name: string;
  majorDept: string;
  /** fcfs only: which seat pool the student took. */
  pool: 'reserved' | 'general' | null;
  /** When the seat was taken or the lottery entry made, epoch ms. */
  ts: number;
  /** Lottery only, after the draw; null before it, after an undo, or for first-come courses. */
  won: boolean | null;
  /** Why, after the draw: `conflict` = gave the seat up because a higher-priority course holds that period. */
  reason: DrawReason | null;
}

export type DrawReason = 'won' | 'lost' | 'conflict';

export interface StudentLookup {
  student: { id: string; studentId: string; email: string; name: string; majorDept: string };
  lastSubmitAt: number | null;
  holdings: { courseId: string; code: string; kind: 'seat' | 'lottery'; name: string; department: string }[];
}

export interface AuditEntry {
  id: string;
  admin: string;
  action: string;
  detail: Record<string, unknown>;
  createdAt: number | null;
}

/** Thrown when a confirmed admin response misses a field or has the wrong type; the message names the field. */
export class AdminParseError extends Error {
  constructor(public readonly field: string) {
    super(`伺服器回應格式不符：缺少或錯誤的 ${field} 欄位`);
    this.name = 'AdminParseError';
  }
}

type Obj = Record<string, unknown>;

const obj = (v: unknown, at: string): Obj => {
  if (!isRecord(v)) throw new AdminParseError(at);
  return v;
};
const reqStr = (r: Obj, key: string, at: string): string => {
  const v = r[key];
  if (typeof v !== 'string') throw new AdminParseError(`${at}.${key}`);
  return v;
};
const reqNum = (r: Obj, key: string, at: string): number => {
  const v = r[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new AdminParseError(`${at}.${key}`);
  return v;
};
const reqNumOrNull = (r: Obj, key: string, at: string): number | null => (r[key] === null ? null : reqNum(r, key, at));
const reqArray = (r: Obj, key: string, at: string): unknown[] => {
  const v = r[key];
  if (!Array.isArray(v)) throw new AdminParseError(`${at}.${key}`);
  return v;
};
/** A string that may legitimately be null in the data (e.g. a missing student id); any other type is an error. */
const strOrEmpty = (r: Obj, key: string, at: string): string => {
  const v = r[key];
  if (v === null || v === undefined) return '';
  if (typeof v !== 'string') throw new AdminParseError(`${at}.${key}`);
  return v;
};

// Login, logout and the audit log were not part of the confirmed contract change; they keep their lenient parsing.
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
const list = (v: unknown) => (Array.isArray(v) ? v.filter(isRecord) : []);

export function parsePage<T>(v: unknown, item: (r: Obj) => T | null): Page<T> {
  const r = isRecord(v) ? v : {};
  return {
    items: list(r.items)
      .map(item)
      .filter((x): x is T => x !== null),
    total: num(r.total),
    offset: num(r.offset),
    limit: num(r.limit),
  };
}

/** `{ items, total, offset, limit }` with every item checked; a bad item fails the whole page. */
export function parseStrictPage<T>(v: unknown, at: string, item: (r: Obj, at: string) => T): Page<T> {
  const r = obj(v, at);
  return {
    items: reqArray(r, 'items', at).map((x, i) => item(obj(x, `${at}.items[${i}]`), `${at}.items[${i}]`)),
    total: reqNum(r, 'total', at),
    offset: reqNum(r, 'offset', at),
    limit: reqNum(r, 'limit', at),
  };
}

const parseAdmin = (v: unknown): Admin | null => {
  const a = isRecord(v) && isRecord(v.admin) ? v.admin : null;
  return a && str(a.id) ? { id: str(a.id), username: str(a.username) } : null;
};

export const parseLoad = (v: unknown, at = 'overview.load'): LoadStats => {
  const r = obj(v, at);
  return {
    queued: reqNum(r, 'queued', at),
    accepted1m: reqNum(r, 'accepted1m', at),
    accepted5m: reqNum(r, 'accepted5m', at),
    cooldownRejected5m: reqNum(r, 'cooldownRejected5m', at),
    avgDecideMs5m: reqNumOrNull(r, 'avgDecideMs5m', at),
  };
};

/** `{ drawId, drawnAt, courses, entries, winners }`, or null when nothing is drawn; GET /lottery and overview.lottery. */
export const parseDraw = (v: unknown, at = 'lottery'): LotteryDraw | null => {
  if (v === null) return null;
  const r = obj(v, at);
  return {
    drawId: reqStr(r, 'drawId', at),
    drawnAt: reqNum(r, 'drawnAt', at),
    courses: reqNum(r, 'courses', at),
    entries: reqNum(r, 'entries', at),
    winners: reqNum(r, 'winners', at),
  };
};

export const parseDrawResult = (v: unknown): DrawResult => {
  const r = obj(v, 'draw');
  return { drawId: reqStr(r, 'drawId', 'draw'), courses: reqNum(r, 'courses', 'draw'), entries: reqNum(r, 'entries', 'draw'), winners: reqNum(r, 'winners', 'draw') };
};

export const parseOverview = (v: unknown): Overview => {
  const at = 'overview';
  const r = obj(v, at);
  if (!isEnrollPhase(r.phase)) throw new AdminParseError(`${at}.phase`);
  // lottery must be present: null means "not drawn", a missing key means the shape is wrong.
  if (!('lottery' in r)) throw new AdminParseError(`${at}.lottery`);
  return {
    phase: r.phase,
    cooldownMinutes: reqNum(r, 'cooldownMinutes', at),
    submittedUsers: reqNum(r, 'submittedUsers', at),
    seats: reqNum(r, 'seats', at),
    lotteryEntries: reqNum(r, 'lotteryEntries', at),
    lotteryCourses: reqNum(r, 'lotteryCourses', at),
    load: parseLoad(r.load),
    lottery: parseDraw(r.lottery, `${at}.lottery`),
  };
};

export const parseCourse = (c: Obj, at = 'course'): AdminCourse => ({
  courseId: reqStr(c, 'courseId', at),
  code: reqStr(c, 'code', at),
  serial: reqStr(c, 'serial', at),
  name: reqStr(c, 'name', at),
  dept: reqStr(c, 'dept', at),
  count: reqNum(c, 'count', at),
  capacity: reqNum(c, 'capacity', at),
});

/** 「課號 · 開課序號 · 課名」, skipping parts that are empty. */
export const courseLabel = (c: { code: string; serial: string; name: string }) =>
  [c.code, c.serial, c.name].filter((x) => x.trim() !== '').join(' · ');

export const parseRosterRow = (r: Obj, at = 'roster'): RosterRow => {
  if (r.pool !== undefined && r.pool !== null && r.pool !== 'reserved' && r.pool !== 'general') throw new AdminParseError(`${at}.pool`);
  // won exists only for a lottery course after the draw; absent before it or after an undo.
  if (r.won !== undefined && typeof r.won !== 'boolean') throw new AdminParseError(`${at}.won`);
  if (r.reason !== undefined && r.reason !== 'won' && r.reason !== 'lost' && r.reason !== 'conflict') throw new AdminParseError(`${at}.reason`);
  return {
    userId: reqStr(r, 'userId', at),
    studentId: strOrEmpty(r, 'studentId', at).toUpperCase(),
    name: strOrEmpty(r, 'name', at),
    majorDept: strOrEmpty(r, 'majorDept', at),
    pool: r.pool === 'reserved' || r.pool === 'general' ? r.pool : null,
    ts: reqNum(r, 'ts', at),
    won: typeof r.won === 'boolean' ? r.won : null,
    reason: r.reason === 'won' || r.reason === 'lost' || r.reason === 'conflict' ? r.reason : null,
  };
};

export const parseStudent = (v: unknown): StudentLookup => {
  const r = obj(v, 'student');
  const sAt = 'student.student';
  const s = obj(r.student, sAt);
  return {
    student: {
      id: reqStr(s, 'id', sAt),
      studentId: reqStr(s, 'studentId', sAt).toUpperCase(),
      email: reqStr(s, 'email', sAt),
      name: reqStr(s, 'name', sAt),
      majorDept: reqStr(s, 'majorDept', sAt),
    },
    lastSubmitAt: reqNumOrNull(r, 'lastSubmitAt', 'student'),
    holdings: reqArray(r, 'holdings', 'student').map((x, i) => {
      const at = `student.holdings[${i}]`;
      const h = obj(x, at);
      if (h.kind !== 'seat' && h.kind !== 'lottery') throw new AdminParseError(`${at}.kind`);
      return {
        courseId: reqStr(h, 'courseId', at),
        code: reqStr(h, 'code', at),
        kind: h.kind,
        name: reqStr(h, 'name', at),
        department: reqStr(h, 'department', at),
      };
    }),
  };
};

export const parseAudit = (r: Obj): AuditEntry | null => ({
  id: str(r.id),
  admin: str(r.admin),
  action: str(r.action),
  detail: isRecord(r.detail) ? r.detail : {},
  createdAt: parseTimestamp(r.createdAt),
});

/** Kept at 10 per request while local D1 is under load. */
export const PAGE_SIZE = 10;
/** Course lists and rosters load this many at a time; "load more" asks for the next batch. */
export const LIST_SIZE = 50;

export interface CoursePage {
  items: AdminCourse[];
  hasMore: boolean;
}

export interface RosterPage {
  items: RosterRow[];
  total: number;
  /** Cursor for the next batch; null when this was the last. */
  next: string | null;
}

const parseItems = <T,>(r: Obj, at: string, item: (r: Obj, at: string) => T): T[] =>
  reqArray(r, 'items', at).map((x, i) => item(obj(x, `${at}.items[${i}]`), `${at}.items[${i}]`));

export function parseCoursePage(v: unknown): CoursePage {
  const r = obj(v, 'courses');
  if (typeof r.hasMore !== 'boolean') throw new AdminParseError('courses.hasMore');
  return { items: parseItems(r, 'courses', parseCourse), hasMore: r.hasMore };
}

export function parseRosterPage(v: unknown): RosterPage {
  const r = obj(v, 'roster');
  const next = r.next;
  if (next !== null && typeof next !== 'string') throw new AdminParseError('roster.next');
  return { items: parseItems(r, 'roster', parseRosterRow), total: reqNum(r, 'total', 'roster'), next };
}

export const adminApi = {
  async me(): Promise<Admin | null> {
    return parseAdmin(await request('GET', '/api/admin/me'));
  },
  async login(username: string, password: string): Promise<Admin | null> {
    return parseAdmin(await request('POST', '/api/admin/login', { body: { username, password } }));
  },
  async logout(): Promise<void> {
    await request('POST', '/api/admin/logout');
  },
  async overview(semester: string): Promise<Overview> {
    return parseOverview(await request('GET', '/api/admin/overview', { query: { semester } }));
  },
  /** 409 「請先還原抽籤結果」 when moving back to phase1 after a draw; 400 for phase2. */
  async setPhase(semester: string, phase: EnrollPhase): Promise<EnrollPhase> {
    const r = await request('PUT', '/api/admin/phase', { query: { semester }, body: { phase } });
    return parsePhase(isRecord(r) ? r.phase : null);
  },
  async setCooldown(semester: string, minutes: number): Promise<number> {
    const r = await request('PUT', '/api/admin/cooldown', { query: { semester }, body: { minutes } });
    return isRecord(r) ? num(r.cooldownMinutes) : minutes;
  },
  async courses(semester: string, kind: RosterKind, offset: number, limit = LIST_SIZE): Promise<CoursePage> {
    return parseCoursePage(await request('GET', '/api/admin/courses', { query: { semester, kind, offset, limit } }));
  },
  /** `after` is the previous page's `next`; null starts from the top. */
  async roster(semester: string, courseId: string, kind: RosterKind, after: string | null, limit = LIST_SIZE): Promise<RosterPage> {
    const path = `/api/admin/courses/${encodeURIComponent(courseId)}/roster`;
    return parseRosterPage(await request('GET', path, { query: { semester, kind, limit, after: after ?? undefined } }));
  },
  async student(semester: string, studentId: string): Promise<StudentLookup> {
    return parseStudent(await request('GET', `/api/admin/students/${encodeURIComponent(studentId.trim())}`, { query: { semester } }));
  },
  async lottery(semester: string): Promise<LotteryDraw | null> {
    return parseDraw(await request('GET', '/api/admin/lottery', { query: { semester } }));
  },
  /** 409 「只能在抽籤期間開獎」 or 「已開獎，請先還原」; the error carries the server's message. */
  async draw(semester: string): Promise<DrawResult> {
    return parseDrawResult(await request('POST', '/api/admin/lottery/draw', { query: { semester } }));
  },
  /** Deletes this semester's results, if any, and always moves the phase back to phase1. */
  async undoDraw(semester: string): Promise<number> {
    return reqNum(obj(await request('DELETE', '/api/admin/lottery', { query: { semester } }), 'undo'), 'deleted', 'undo');
  },
  async audit(offset: number, limit = PAGE_SIZE): Promise<Page<AuditEntry>> {
    return parsePage(await request('GET', '/api/admin/audit', { query: { offset, limit } }), parseAudit);
  },
};
