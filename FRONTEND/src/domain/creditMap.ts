import { COMMON_PARTS, COMMON_TOTAL, GE_AREAS, GE_AREA_KEYS, commonSlotOf, type CommonPart, type CommonSlot, type GeArea } from './commonCredits';
import type { Course } from './types';

export const BUCKETS = ['common', 'deptRequired', 'deptElective', 'free'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const BUCKET_LABEL: Record<Bucket | 'total', string> = {
  common: '共同必修',
  deptRequired: '系必修',
  deptElective: '系選修',
  free: '自由選修',
  total: '畢業最低',
};

export type MapSection = 'dept_required' | 'dept_elective' | 'free_elective';

export interface MapCourse {
  code: string;
  name: string;
  credits: number;
  section: MapSection;
  groupPath: string;
  groupName: string;
  remarks: string;
}

export interface CurriculumMap {
  deptCode: string;
  deptName: string;
  year: string;
  required: Record<Bucket | 'total', number>;
  commonGroups: string[];
  courses: MapCourse[];
}

export interface CustomCourse {
  id: string;
  name: string;
  credits: number;
  bucket: Bucket;
  /** Only for bucket 'common'; older records have none and count toward the common total alone. */
  slot?: CommonSlot;
}

export interface CreditRecord {
  takenCodes: string[];
  custom: CustomCourse[];
}

export const EMPTY_RECORD: CreditRecord = { takenCodes: [], custom: [] };

export interface BucketProgress {
  /** null when the department has no map, so there is no target. */
  required: number | null;
  done: number;
  inProgress: number;
}

export type CreditProgress = Record<Bucket | 'total', BucketProgress>;

/** Where one counted course landed, before overflow; the view lists these per bucket. */
export interface CountedCourse {
  key: string;
  name: string;
  credits: number;
  bucket: Bucket;
  state: 'done' | 'inProgress';
  source: 'map' | 'schedule' | 'custom';
  slot?: CommonSlot;
}

const SECTION_BUCKET: Partial<Record<MapSection, Bucket>> = { dept_required: 'deptRequired', dept_elective: 'deptElective' };

/** Rules 1–4: map section by code first, then a common slot from the course itself, else free elective. */
function placeOf(c: { code: string; name: string; type?: string }, mapByCode: ReadonlyMap<string, MapCourse>): { bucket: Bucket; slot?: CommonSlot } {
  const section = mapByCode.get(c.code)?.section;
  const fromMap = section && SECTION_BUCKET[section];
  if (fromMap) return { bucket: fromMap };
  const slot = c.type ? commonSlotOf({ code: c.code, name: c.name, type: c.type }) : null;
  return slot ? { bucket: 'common', slot } : { bucket: 'free' };
}

/** Each course counted once (by code), taken before in progress; custom entries use their own bucket. */
export function countCourses(map: CurriculumMap | null, record: CreditRecord, scheduled: readonly Course[]): CountedCourse[] {
  const mapByCode = new Map((map?.courses ?? []).map((c) => [c.code, c]));
  const seen = new Set<string>();
  const out: CountedCourse[] = [];
  for (const code of record.takenCodes) {
    const c = mapByCode.get(code);
    if (!c || seen.has(code)) continue;
    seen.add(code);
    out.push({ key: code, name: c.name, credits: c.credits, ...placeOf({ code, name: c.name }, mapByCode), state: 'done', source: 'map' });
  }
  for (const c of scheduled) {
    if (seen.has(c.code)) continue;
    seen.add(c.code);
    out.push({ key: c.code, name: c.name, credits: c.credits, ...placeOf(c, mapByCode), state: 'inProgress', source: 'schedule' });
  }
  for (const c of record.custom) {
    out.push({
      key: `custom:${c.id}`,
      name: c.name,
      credits: c.credits,
      bucket: c.bucket,
      ...(c.bucket === 'common' && c.slot ? { slot: c.slot } : {}),
      state: 'done',
      source: 'custom',
    });
  }
  return out;
}

interface Credits {
  done: number;
  inProgress: number;
}
const ZERO: Credits = { done: 0, inProgress: 0 };
const add = (a: Credits, b: Credits): Credits => ({ done: a.done + b.done, inProgress: a.inProgress + b.inProgress });
const sub = (a: Credits, b: Credits): Credits => ({ done: a.done - b.done, inProgress: a.inProgress - b.inProgress });

/** Done credits fill the cap first, in-progress only the gap left; returns what is kept. */
function fill(cap: number, c: Credits): Credits {
  const done = Math.min(c.done, cap);
  return { done, inProgress: Math.min(c.inProgress, Math.max(0, cap - done)) };
}

export interface PartProgress extends Credits {
  /** Minimum to reach; null when the part only has a maximum or no target. */
  required: number | null;
  max?: number;
}

export interface CommonBreakdown {
  parts: Record<CommonPart, PartProgress>;
  areas: Record<GeArea, PartProgress>;
  /** Common custom entries saved before slots existed. */
  unassigned: Credits;
  /** What counts toward the common bucket, and what overflows to free elective. */
  kept: Credits;
  overflow: Credits;
}

/**
 * Common required, split into Chinese, English, GE and PE. Credits beyond each part's minimum, beyond the
 * self-study maximum, and beyond the common total flow to free elective. Without a map nothing is capped.
 */
export function commonBreakdown(map: CurriculumMap | null, record: CreditRecord, scheduled: readonly Course[]): CommonBreakdown {
  const raw = new Map<CommonSlot | 'unassigned', Credits>();
  for (const c of countCourses(map, record, scheduled)) {
    if (c.bucket !== 'common') continue;
    const key = c.slot ?? 'unassigned';
    raw.set(key, add(raw.get(key) ?? ZERO, c.state === 'done' ? { done: c.credits, inProgress: 0 } : { done: 0, inProgress: c.credits }));
  }
  const of = (k: CommonSlot | 'unassigned') => raw.get(k) ?? ZERO;
  const cap = (limit: number, c: Credits) => (map ? fill(limit, c) : c);

  const areas = {} as Record<GeArea, PartProgress>;
  let geRaw = ZERO;
  for (const a of GE_AREA_KEYS) {
    const { min, max } = GE_AREAS[a];
    const kept = max === undefined ? of(`ge:${a}`) : cap(max, of(`ge:${a}`));
    areas[a] = { required: min ?? null, ...(max === undefined ? {} : { max }), ...kept };
    geRaw = add(geRaw, kept);
  }

  const parts = {} as Record<CommonPart, PartProgress>;
  let kept = of('unassigned');
  for (const part of Object.keys(COMMON_PARTS) as CommonPart[]) {
    const partRaw = part === 'ge' ? geRaw : of(part);
    const k = cap(COMMON_PARTS[part].min, partRaw);
    parts[part] = { required: COMMON_PARTS[part].min, ...k };
    kept = add(kept, k);
  }
  const target = map ? map.required.common || COMMON_TOTAL : null;
  if (target !== null) kept = fill(target, kept);

  const total = [...raw.values()].reduce(add, ZERO);
  return { parts, areas, unassigned: of('unassigned'), kept, overflow: sub(total, kept) };
}

/**
 * Rules 1–7. Common, required and elective credits beyond the target flow into free elective (rule 6):
 * done credits fill the target first, in-progress only the gap left, and each overflow keeps its state.
 */
export function computeProgress(map: CurriculumMap | null, record: CreditRecord, scheduled: readonly Course[]): CreditProgress {
  const raw = Object.fromEntries(BUCKETS.map((b) => [b, { done: 0, inProgress: 0 }])) as Record<Bucket, { done: number; inProgress: number }>;
  for (const c of countCourses(map, record, scheduled)) raw[c.bucket][c.state] += c.credits;

  const progress = {} as CreditProgress;
  const common = commonBreakdown(map, record, scheduled);
  progress.common = { required: map ? map.required.common || COMMON_TOTAL : null, ...common.kept };
  let overDone = common.overflow.done;
  let overIn = common.overflow.inProgress;
  for (const b of ['deptRequired', 'deptElective'] as const) {
    const { done, inProgress } = raw[b];
    if (!map) {
      progress[b] = { required: null, done, inProgress };
      continue;
    }
    const target = map.required[b];
    const keptDone = Math.min(done, target);
    const keptIn = Math.min(inProgress, Math.max(0, target - keptDone));
    overDone += done - keptDone;
    overIn += inProgress - keptIn;
    progress[b] = { required: target, done: keptDone, inProgress: keptIn };
  }
  progress.free = { required: map ? map.required.free : null, done: raw.free.done + overDone, inProgress: raw.free.inProgress + overIn };
  progress.total = {
    required: map ? map.required.total : null,
    done: BUCKETS.reduce((n, b) => n + progress[b].done, 0),
    inProgress: BUCKETS.reduce((n, b) => n + progress[b].inProgress, 0),
  };
  return progress;
}

/** Credits still missing for a bucket after counting both done and in-progress; null without a target. */
export const remaining = (p: BucketProgress) => (p.required === null ? null : Math.max(0, p.required - p.done - p.inProgress));
